import assert from "node:assert/strict";
import { test } from "node:test";
import { createHandler, firstOpenDate } from "../app.mjs";
import { validatePuzzle } from "../validate.mjs";

// A 3x3 with no blocks: 1-3 across at rows 0-2 (1, 4, 5), down 1-3.
const puzzle = (date, letters = "CATAREDYE") => ({
  version: "http://ipuz.org/v2",
  kind: ["http://ipuz.org/crossword#1"],
  title: date,
  author: "Test",
  dimensions: { width: 3, height: 3 },
  puzzle: [
    [1, 2, 3],
    [4, 0, 0],
    [5, 0, 0],
  ],
  solution: [0, 1, 2].map((r) => [...letters.slice(r * 3, r * 3 + 3)]),
  clues: {
    Across: [
      [1, "Pet"],
      [4, "Region"],
      [5, "Colour"],
    ],
    Down: [
      [1, "Down one"],
      [2, "Down two"],
      [3, "Down three"],
    ],
  },
});

// A fake word list store: current and backup copies with modified times.
function fakeWordList(text, { backupAt = null, clock }) {
  const state = {
    current:
      text === null
        ? null
        : { text, at: new Date("2027-01-01T00:00:00Z"), etag: "e0" },
    backup: backupAt
      ? { text: "OLD;50\n", at: new Date(backupAt), etag: "b" }
      : null,
    writes: 0,
    conflicts: 0,
  };
  let version = 0;
  return {
    state,
    read: async () =>
      state.current
        ? { text: state.current.text, etag: state.current.etag }
        : null,
    async write(text, etag) {
      if (state.conflicts > 0) {
        state.conflicts--;
        // someone else saved first
        state.current = { ...state.current, etag: `x${++version}` };
        throw Object.assign(new Error("changed"), {
          name: "PreconditionFailed",
        });
      }
      if (etag !== state.current.etag) {
        throw Object.assign(new Error("changed"), {
          name: "PreconditionFailed",
        });
      }
      state.writes++;
      state.current = { text, at: clock(), etag: `e${++version}` };
    },
    info: async () => ({
      updatedAt: state.current?.at ?? null,
      backupAt: state.backup?.at ?? null,
    }),
    async backup() {
      state.backup = { ...state.current, at: clock() };
    },
    async restore() {
      if (!state.backup) return false;
      state.current = { ...state.backup, at: clock(), etag: `e${++version}` };
      return true;
    },
    url: async () => "https://signed.example/wordlist",
  };
}

function setup({
  site = {},
  queue = {},
  now = "2027-01-10T05:00:00Z",
  words = "ABC;50\nKIASU;50\nCOLOR;30\n",
  backupAt = null,
} = {}) {
  const buckets = { site: { ...site }, queue: { ...queue } };
  const invalidated = [];
  const clock = () => new Date(now);
  const wordlist = fakeWordList(words, { backupAt, clock });
  const store = {
    list: async (b) => Object.keys(buckets[b]),
    get: async (b, k) => buckets[b][k] ?? null,
    put: async (b, k, v) => {
      buckets[b][k] = v;
    },
    remove: async (b, k) => {
      delete buckets[b][k];
    },
  };
  const handler = createHandler({
    store,
    verify: async (t) =>
      ({ admin: "auth0|admin", other: "auth0|other" })[t] ?? null,
    invalidate: async (paths) => invalidated.push(...paths),
    wordlist,
    admins: ["auth0|admin"],
    now: () => new Date(now),
  });
  const call = async (method, path, body, token = "admin") => {
    const res = await handler({
      rawPath: path,
      requestContext: { http: { method } },
      headers: token ? { "x-auth-token": token } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.statusCode, body: JSON.parse(res.body) };
  };
  return { call, buckets, invalidated, wordlist: wordlist.state };
}

const k = (d) => `crosswords/${d}.json`;

test("the publish cut-off is 10am Singapore time", () => {
  assert.equal(firstOpenDate(new Date("2027-01-10T01:59:00Z")), "2027-01-10");
  assert.equal(firstOpenDate(new Date("2027-01-10T02:00:00Z")), "2027-01-11");
  assert.equal(firstOpenDate(new Date("2027-01-10T20:00:00Z")), "2027-01-11");
});

test("needs a valid token, and admin for everything but /me", async () => {
  const { call } = setup();
  assert.equal(
    (await call("GET", "/api/builder/puzzles", undefined, null)).status,
    401,
  );
  assert.equal(
    (await call("GET", "/api/builder/puzzles", undefined, "bogus")).status,
    401,
  );
  assert.equal(
    (await call("GET", "/api/builder/puzzles", undefined, "other")).status,
    403,
  );
  const me = await call("GET", "/api/builder/me", undefined, "other");
  assert.deepEqual(me.body, { sub: "auth0|other", admin: false });
  assert.equal((await call("GET", "/api/builder/me")).body.admin, true);
});

test("lists published and queued dates", async () => {
  const { call } = setup({
    site: {
      [k("2027-01-09")]: "{}",
      "crosswords/latest.json": "{}",
      "assets/x.js": "",
    },
    queue: { [k("2027-01-09")]: "{}", [k("2027-01-12")]: "{}" },
  });
  const { body } = await call("GET", "/api/builder/puzzles");
  assert.deepEqual(body.puzzles, [
    { date: "2027-01-09", status: "published" },
    { date: "2027-01-12", status: "queued" },
  ]);
  assert.equal(body.firstOpenDate, "2027-01-11");
});

test("opens a puzzle, preferring the live copy", async () => {
  const live = puzzle("2027-01-09", "CATAREDYS");
  const { call } = setup({
    site: { [k("2027-01-09")]: JSON.stringify(live) },
    queue: { [k("2027-01-09")]: JSON.stringify(puzzle("2027-01-09")) },
  });
  const res = await call("GET", "/api/builder/puzzles/2027-01-09");
  assert.equal(res.body.status, "published");
  assert.deepEqual(res.body.puzzle, live);
  assert.equal(
    (await call("GET", "/api/builder/puzzles/2027-01-20")).status,
    404,
  );
  assert.equal(
    (await call("GET", "/api/builder/puzzles/2027-02-30")).status,
    404,
  );
});

test("queues a valid puzzle for an open date", async () => {
  const { call, buckets, invalidated } = setup();
  const res = await call(
    "PUT",
    "/api/builder/puzzles/2027-01-11",
    puzzle("2027-01-11"),
  );
  assert.deepEqual(res, { status: 200, body: { status: "queued" } });
  assert.ok(buckets.queue[k("2027-01-11")]);
  assert.deepEqual(buckets.site, {});
  assert.deepEqual(invalidated, []);
});

test("rejects unfinished or mismatched puzzles", async () => {
  const { call, buckets } = setup();
  const blank = puzzle("2027-01-11", "CAT AREDYE");
  let res = await call("PUT", "/api/builder/puzzles/2027-01-11", blank);
  assert.equal(res.status, 422);
  assert.match(res.body.errors.join(" "), /empty/);
  const noClue = puzzle("2027-01-11");
  noClue.clues.Down[1][1] = " ";
  res = await call("PUT", "/api/builder/puzzles/2027-01-11", noClue);
  assert.match(res.body.errors.join(" "), /2 Down needs a clue/);
  res = await call(
    "PUT",
    "/api/builder/puzzles/2027-01-12",
    puzzle("2027-01-11"),
  );
  assert.match(res.body.errors.join(" "), /title should be the date/);
  assert.deepEqual(buckets.queue, {});
});

test("won't schedule a date that has passed", async () => {
  const { call } = setup();
  const res = await call(
    "PUT",
    "/api/builder/puzzles/2027-01-10",
    puzzle("2027-01-10"),
  );
  assert.equal(res.status, 400);
});

test("saving a published puzzle updates it everywhere", async () => {
  const old = JSON.stringify(puzzle("2027-01-09"));
  const { call, buckets, invalidated } = setup({
    site: {
      [k("2027-01-08")]: "{}",
      [k("2027-01-09")]: old,
      "crosswords/latest.json": old,
    },
    queue: { [k("2027-01-09")]: old },
  });
  const edited = puzzle("2027-01-09");
  edited.clues.Across[0][1] = "Feline";
  const res = await call("PUT", "/api/builder/puzzles/2027-01-09", edited);
  assert.deepEqual(res.body, { status: "published" });
  for (const copy of [
    buckets.site[k("2027-01-09")],
    buckets.queue[k("2027-01-09")],
    buckets.site["crosswords/latest.json"],
  ]) {
    assert.equal(JSON.parse(copy).clues.Across[0][1], "Feline");
  }
  assert.deepEqual(invalidated, [
    "/crosswords/2027-01-09.json",
    "/crosswords/latest.json",
  ]);
});

test("an older published puzzle leaves latest.json alone", async () => {
  const { call, buckets, invalidated } = setup({
    site: {
      [k("2027-01-08")]: "{}",
      [k("2027-01-09")]: "{}",
      "crosswords/latest.json": "latest",
    },
  });
  await call("PUT", "/api/builder/puzzles/2027-01-08", puzzle("2027-01-08"));
  assert.equal(buckets.site["crosswords/latest.json"], "latest");
  assert.deepEqual(invalidated, ["/crosswords/2027-01-08.json"]);
});

test("removes and moves queued puzzles only", async () => {
  const { call, buckets } = setup({
    site: { [k("2027-01-09")]: "{}" },
    queue: {
      [k("2027-01-09")]: "{}",
      [k("2027-01-12")]: JSON.stringify(puzzle("2027-01-12")),
      [k("2027-01-13")]: "{}",
    },
  });
  assert.equal(
    (await call("DELETE", "/api/builder/puzzles/2027-01-09")).status,
    409,
  );
  assert.equal(
    (
      await call("POST", "/api/builder/puzzles/2027-01-09/move", {
        to: "2027-01-20",
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await call("POST", "/api/builder/puzzles/2027-01-12/move", {
        to: "2027-01-13",
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await call("POST", "/api/builder/puzzles/2027-01-12/move", {
        to: "2027-01-10",
      })
    ).status,
    400,
  );

  const moved = await call("POST", "/api/builder/puzzles/2027-01-12/move", {
    to: "2027-01-15",
  });
  assert.deepEqual(moved.body, { date: "2027-01-15", status: "queued" });
  assert.equal(buckets.queue[k("2027-01-12")], undefined);
  assert.equal(JSON.parse(buckets.queue[k("2027-01-15")]).title, "2027-01-15");

  assert.equal(
    (await call("DELETE", "/api/builder/puzzles/2027-01-13")).status,
    200,
  );
  assert.equal(buckets.queue[k("2027-01-13")], undefined);
  assert.equal(
    (await call("DELETE", "/api/builder/puzzles/2027-01-13")).status,
    404,
  );
});

test("the validator accepts the shape the builder exports", () => {
  assert.deepEqual(validatePuzzle(puzzle("2027-01-11"), "2027-01-11"), []);
  const circled = puzzle("2027-01-11");
  circled.puzzle[1][1] = { cell: 0, style: { shapebg: "circle" } };
  assert.deepEqual(validatePuzzle(circled, "2027-01-11"), []);
  const misnumbered = puzzle("2027-01-11");
  misnumbered.puzzle[0][1] = 7;
  assert.match(
    validatePuzzle(misnumbered, "2027-01-11").join(" "),
    /numbers are wrong/,
  );
});

test("hands out a signed link to the word list", async () => {
  const { call } = setup();
  const res = await call("GET", "/api/builder/wordlist");
  assert.equal(res.status, 200);
  assert.equal(res.body.url, "https://signed.example/wordlist");
  assert.equal(res.body.updatedAt, "2027-01-01T00:00:00.000Z");
  assert.equal(res.body.backupAt, null);
  assert.equal(
    (await call("GET", "/api/builder/wordlist", undefined, "other")).status,
    403,
  );
  const empty = setup({ words: null });
  assert.equal((await empty.call("GET", "/api/builder/wordlist")).status, 404);
});

test("saves word list changes, backing up before the day's first", async () => {
  const { call, wordlist } = setup({ backupAt: "2027-01-09T10:00:00Z" });
  const res = await call("POST", "/api/builder/wordlist/changes", {
    changes: [
      { word: "HDB", score: 50 },
      { word: "COLOR", score: 0 },
      { word: "ABC", remove: true },
    ],
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.count, 3);
  assert.equal(wordlist.current.text, "COLOR;0\nHDB;50\nKIASU;50\n");
  // The backup is the list as it was before today's first change.
  assert.equal(wordlist.backup.text, "ABC;50\nKIASU;50\nCOLOR;30\n");
  assert.equal(res.body.backupAt, "2027-01-10T05:00:00.000Z");

  // A second change the same day leaves the backup alone.
  await call("POST", "/api/builder/wordlist/changes", {
    changes: [{ word: "LAH", score: 55 }],
  });
  assert.equal(wordlist.backup.text, "ABC;50\nKIASU;50\nCOLOR;30\n");
  assert.match(wordlist.current.text, /LAH;55/);
});

test("the backup day turns over at midnight in Singapore", async () => {
  // 15:59 UTC is 23:59 in Singapore, so a backup at 10:00 UTC is the same day
  let t = setup({
    now: "2027-01-10T15:59:00Z",
    backupAt: "2027-01-10T01:00:00Z",
  });
  await t.call("POST", "/api/builder/wordlist/changes", {
    changes: [{ word: "A", score: 50 }],
  });
  assert.equal(t.wordlist.backup.text, "OLD;50\n");
  // 16:00 UTC is midnight in Singapore: a new day, so a new backup
  t = setup({ now: "2027-01-10T16:00:00Z", backupAt: "2027-01-10T01:00:00Z" });
  await t.call("POST", "/api/builder/wordlist/changes", {
    changes: [{ word: "A", score: 50 }],
  });
  assert.equal(t.wordlist.backup.text, "ABC;50\nKIASU;50\nCOLOR;30\n");
});

test("retries when the list changed underneath, without losing changes", async () => {
  const { call, wordlist } = setup();
  wordlist.conflicts = 1;
  const res = await call("POST", "/api/builder/wordlist/changes", {
    changes: [{ word: "HDB", score: 50 }],
  });
  assert.equal(res.status, 200);
  assert.equal(wordlist.writes, 1);
  assert.match(wordlist.current.text, /HDB;50/);
  wordlist.conflicts = 5;
  const failed = await call("POST", "/api/builder/wordlist/changes", {
    changes: [{ word: "X", score: 50 }],
  });
  assert.equal(failed.status, 500);
});

test("rejects bad word list changes", async () => {
  const { call, wordlist } = setup();
  for (const changes of [
    [],
    [{ word: "lower", score: 50 }],
    [{ word: "HDB", score: 101 }],
    [{ word: "HDB", score: 4.5 }],
    [{ word: "HDB" }],
    [{ word: "H D B", score: 50 }],
  ]) {
    const res = await call("POST", "/api/builder/wordlist/changes", {
      changes,
    });
    assert.equal(res.status, 422, JSON.stringify(changes));
  }
  assert.equal(wordlist.writes, 0);
});

test("restores the backup", async () => {
  const none = setup();
  assert.equal(
    (await none.call("POST", "/api/builder/wordlist/restore")).status,
    404,
  );
  const { call, wordlist } = setup({ backupAt: "2027-01-09T10:00:00Z" });
  const res = await call("POST", "/api/builder/wordlist/restore");
  assert.deepEqual([res.status, res.body.count], [200, 1]);
  assert.equal(wordlist.current.text, "OLD;50\n");
});

test("collects past clues by answer, newest first", async () => {
  const older = puzzle("2027-01-08");
  const newer = puzzle("2027-01-09");
  newer.clues.Across[0][1] = "Feline";
  const queued = puzzle("2027-01-12");
  queued.clues.Across[0][1] = "Kitty";
  const { call } = setup({
    site: {
      [k("2027-01-08")]: JSON.stringify(older),
      [k("2027-01-09")]: JSON.stringify(newer),
      "crosswords/latest.json": "{}",
    },
    queue: {
      [k("2027-01-09")]: JSON.stringify(older),
      [k("2027-01-12")]: JSON.stringify(queued),
    },
  });
  const res = await call("GET", "/api/builder/clues");
  assert.deepEqual(res.body.clues.CAT, [
    { date: "2027-01-12", clue: "Kitty" },
    { date: "2027-01-09", clue: "Feline" },
    { date: "2027-01-08", clue: "Pet" },
  ]);
  assert.deepEqual(res.body.clues.TEE, [
    { date: "2027-01-12", clue: "Down three" },
    { date: "2027-01-09", clue: "Down three" },
    { date: "2027-01-08", clue: "Down three" },
  ]);
});
