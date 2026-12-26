import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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

const etagOf = (body) => createHash("md5").update(body).digest("hex");

// A fake versioned word list store: every write keeps the copy it replaced.
function fakeWordList(text, { clock }) {
  const state = {
    // oldest first; the last one is current
    versions:
      text === null
        ? []
        : [{ id: "v0", text, at: new Date("2027-01-01T00:00:00Z") }],
    writes: 0,
    conflicts: 0,
    get current() {
      return this.versions.at(-1) ?? null;
    },
  };
  let next = 0;
  const add = (text) =>
    state.versions.push({ id: `v${++next}`, text, at: clock() });
  return {
    state,
    read: async () =>
      state.current
        ? { text: state.current.text, etag: state.current.id }
        : null,
    async write(text, etag) {
      if (state.conflicts > 0) {
        state.conflicts--;
        add(state.current.text); // someone else saved first
      }
      if (etag !== state.current.id) {
        throw Object.assign(new Error("changed"), {
          name: "PreconditionFailed",
        });
      }
      state.writes++;
      add(text);
    },
    info: async () => ({ updatedAt: state.current?.at ?? null }),
    versions: async () =>
      state.versions
        .map((v, i) => ({
          id: v.id,
          savedAt: v.at,
          current: i === state.versions.length - 1,
        }))
        .reverse(),
    async restore(id) {
      const version = state.versions.find((v) => v.id === id);
      if (!version) return false;
      add(version.text);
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
  feedback = [],
} = {}) {
  const buckets = { site: { ...site }, queue: { ...queue } };
  const invalidated = [];
  const reads = [];
  const clock = () => new Date(now);
  const wordlist = fakeWordList(words, { clock });
  const store = {
    // ETags stand in for S3's: they change whenever the content does.
    list: async (b) =>
      Object.entries(buckets[b])
        .filter(([key]) => key.startsWith("crosswords/"))
        .map(([key, body]) => ({ key, etag: etagOf(body) })),
    get: async (b, k) => {
      reads.push(`${b}:${k}`);
      return buckets[b][k] ?? null;
    },
    put: async (b, k, v) => {
      buckets[b][k] = v;
    },
    remove: async (b, k) => {
      delete buckets[b][k];
    },
  };
  const handler = createHandler({
    store,
    feedbackStore: {
      list: async (date) => feedback.filter((a) => a.date === date),
      remove: async () => {},
    },
    verify: async (t) =>
      ({ admin: "auth0|admin", other: "auth0|other" })[t] ?? null,
    invalidate: async (paths) => invalidated.push(...paths),
    wordlist,
    admins: ["auth0|admin"],
    now: () => new Date(now),
  });
  const call = async (method, path, body, token = "admin") => {
    const url = new URL(path, "https://site");
    const res = await handler({
      rawPath: url.pathname,
      queryStringParameters: Object.fromEntries(url.searchParams),
      requestContext: { http: { method } },
      headers: token ? { "x-auth-token": token } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.statusCode, body: JSON.parse(res.body) };
  };
  return { call, buckets, invalidated, reads, wordlist: wordlist.state };
}

const k = (d) => `crosswords/${d}.json`;

test("the publish cut-off is 8am Singapore time", () => {
  assert.equal(firstOpenDate(new Date("2027-01-09T23:59:00Z")), "2027-01-10");
  assert.equal(firstOpenDate(new Date("2027-01-10T00:00:00Z")), "2027-01-11");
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

test("the explanation is optional, but must be short text", () => {
  const errors = (explanation) =>
    validatePuzzle({ ...puzzle("2027-01-11"), explanation }, "2027-01-11");
  assert.deepEqual(errors("Cats sleep a lot."), []);
  assert.match(errors("x".repeat(301)).join(" "), /too long/);
  assert.match(errors(["Cats"]).join(" "), /isn't text/);
});

test("hands out a signed link to the word list", async () => {
  const { call } = setup();
  const res = await call("GET", "/api/builder/wordlist");
  assert.equal(res.status, 200);
  assert.equal(res.body.url, "https://signed.example/wordlist");
  assert.equal(res.body.updatedAt, "2027-01-01T00:00:00.000Z");
  assert.equal(
    (await call("GET", "/api/builder/wordlist", undefined, "other")).status,
    403,
  );
  const empty = setup({ words: null });
  assert.equal((await empty.call("GET", "/api/builder/wordlist")).status, 404);
});

test("saves word list changes, keeping the version before", async () => {
  const { call, wordlist } = setup();
  const res = await call("POST", "/api/builder/wordlist/changes", {
    changes: [
      { word: "HDB", score: 50 },
      { word: "COLOR", score: 0 },
      { word: "ABC", remove: true },
    ],
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.count, 3);
  assert.equal(res.body.updatedAt, "2027-01-10T05:00:00.000Z");
  assert.equal(wordlist.current.text, "COLOR;0\nHDB;50\nKIASU;50\n");
  assert.equal(wordlist.versions[0].text, "ABC;50\nKIASU;50\nCOLOR;30\n");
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

test("lists versions and restores an earlier one", async () => {
  const { call, wordlist } = setup();
  await call("POST", "/api/builder/wordlist/changes", {
    changes: [{ word: "HDB", score: 50 }],
  });
  const listed = await call("GET", "/api/builder/wordlist/versions");
  assert.deepEqual(listed.body.versions, [
    { id: "v1", savedAt: "2027-01-10T05:00:00.000Z", current: true },
    { id: "v0", savedAt: "2027-01-01T00:00:00.000Z", current: false },
  ]);

  const res = await call("POST", "/api/builder/wordlist/restore", {
    versionId: "v0",
  });
  assert.deepEqual([res.status, res.body.count], [200, 3]);
  assert.equal(wordlist.current.text, "ABC;50\nKIASU;50\nCOLOR;30\n");
  // Restoring is a save too, so it can be undone.
  assert.equal(wordlist.versions.length, 3);
  assert.match(wordlist.versions[1].text, /HDB;50/);

  // Only versions on offer: not the current one, nor made-up IDs.
  for (const body of [
    { versionId: "v2" },
    { versionId: "v9" },
    {},
    undefined,
  ]) {
    const bad = await call("POST", "/api/builder/wordlist/restore", body);
    assert.equal(bad.status, 404, JSON.stringify(body));
  }
  assert.equal(wordlist.versions.length, 3);
  assert.equal(
    (await call("GET", "/api/builder/wordlist/versions", undefined, "other"))
      .status,
    403,
  );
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

test("keeps a clue index and only rereads changed puzzles", async () => {
  const one = puzzle("2027-01-08");
  const two = puzzle("2027-01-09");
  const { call, buckets, reads } = setup({
    site: { [k("2027-01-08")]: JSON.stringify(one) },
    queue: { [k("2027-01-12")]: JSON.stringify(two) },
  });
  const puzzleReads = () => reads.filter((r) => r.includes("crosswords/"));

  let res = await call("GET", "/api/builder/clues");
  assert.equal(res.body.clues.CAT.length, 2);
  assert.equal(puzzleReads().length, 2);
  assert.ok(buckets.queue["index/clues.json"]);

  // Nothing changed: no puzzle is read again.
  reads.length = 0;
  res = await call("GET", "/api/builder/clues");
  assert.equal(res.body.clues.CAT.length, 2);
  assert.deepEqual(puzzleReads(), []);

  // Edit one, add one and remove one: only the edited and new ones are read.
  const edited = puzzle("2027-01-12");
  edited.clues.Across[0][1] = "Kitty";
  await call("PUT", "/api/builder/puzzles/2027-01-12", edited);
  buckets.site[k("2027-01-07")] = JSON.stringify(puzzle("2027-01-07"));
  delete buckets.site[k("2027-01-08")];
  reads.length = 0;
  res = await call("GET", "/api/builder/clues");
  assert.deepEqual(puzzleReads().sort(), [
    `queue:${k("2027-01-12")}`,
    `site:${k("2027-01-07")}`,
  ]);
  assert.deepEqual(res.body.clues.CAT, [
    { date: "2027-01-12", clue: "Kitty" },
    { date: "2027-01-07", clue: "Pet" },
  ]);
});

test("past clues still work when the index is unreadable", async () => {
  const { call, buckets } = setup({
    site: { [k("2027-01-08")]: JSON.stringify(puzzle("2027-01-08")) },
    queue: { "index/clues.json": "not json" },
  });
  const res = await call("GET", "/api/builder/clues");
  assert.deepEqual(res.body.clues.CAT, [{ date: "2027-01-08", clue: "Pet" }]);
  assert.equal(JSON.parse(buckets.queue["index/clues.json"]).version, 1);
});

test("only editors can see players' feedback", async () => {
  const { call } = setup({
    feedback: [
      {
        date: "2027-01-09",
        id: "0b5c1a52-7f0e-4c55-9a53-5f7a4a0f1c11",
        difficulty: "hard",
        liked: true,
        comment: "Shiok!",
        hints: true,
        seconds: 412,
        updatedAt: "2027-01-09T01:00:00Z",
      },
    ],
  });
  const path = "/api/builder/feedback?from=2027-01-01&to=2027-01-10";
  assert.equal((await call("GET", path, undefined, "other")).status, 403);
  const { status, body } = await call("GET", path);
  assert.equal(status, 200);
  assert.equal(body.feedback[0].seconds, 412);
});
