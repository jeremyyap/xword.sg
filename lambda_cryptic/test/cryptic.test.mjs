import assert from "node:assert/strict";
import { test } from "node:test";
import { createHandler } from "../app.mjs";
import { clueWords, enumeration, validateClue } from "../clue.mjs";
import { createPageHandler } from "../page.mjs";
import { breakLines } from "../picture.mjs";
import { createPublisher } from "../publish.mjs";
import { firstOpenDate, key } from "../schedule.mjs";

const clue = (date, extra = {}) => ({
  date,
  clue: "Terribly ruin ad for spiky fruit",
  answer: "DURIAN",
  definitions: [[4, 5]],
  indicators: [0],
  indicatorNote: "",
  explanation: "Anagram (terribly) of RUIN AD",
  ...extra,
});
const files = (...dates) =>
  Object.fromEntries(dates.map((d) => [key(d), JSON.stringify(clue(d))]));

function setup({ site = {}, queue = {}, now = "2027-01-10T05:00:00Z" } = {}) {
  const buckets = { site: { ...site }, queue: { ...queue } };
  const store = {
    list: async (b) => Object.keys(buckets[b]),
    get: async (b, k) => buckets[b][k] ?? null,
    put: async (b, k, body) => {
      assert.equal(typeof body, "string");
      buckets[b][k] = body;
    },
    remove: async (b, k) => {
      delete buckets[b][k];
    },
  };
  const clock = () => new Date(now);
  const handler = createHandler({
    store,
    verify: async (token) => (token === "bad" ? null : token),
    admins: ["editor"],
    now: clock,
  });
  const announced = [];
  const publish = createPublisher({
    store,
    announce: async (date) => announced.push(date),
    now: clock,
  });
  const call = async (method, path, body, token = "editor") => {
    const response = await handler({
      rawPath: `/api/editor${path}`,
      requestContext: { http: { method } },
      headers: token ? { "x-auth-token": token } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.statusCode, body: JSON.parse(response.body) };
  };
  return { buckets, call, publish, announced };
}

test("days open at 8am in Singapore", () => {
  assert.equal(firstOpenDate(new Date("2027-01-09T23:59:59Z")), "2027-01-10");
  assert.equal(firstOpenDate(new Date("2027-01-10T00:00:00Z")), "2027-01-11");
});

test("enumeration follows the answer's words", () => {
  assert.equal(enumeration("DURIAN"), "6");
  assert.equal(enumeration("ICE KACANG"), "3,6");
  assert.equal(enumeration("T-SHIRT"), "1-5");
});

test("clue checks", () => {
  const problems = (extra) =>
    validateClue(clue("2027-01-11", extra), "2027-01-11");
  assert.equal(clueWords(clue("").clue).length, 6);
  assert.deepEqual(problems({}), []);
  assert.deepEqual(problems({ indicators: [] }), []);
  assert.deepEqual(problems({ answer: "ICE KACANG" }), []);
  assert.equal(problems({ date: "2027-01-12" }).length, 1);
  assert.equal(problems({ answer: "Durian" }).length, 1);
  assert.equal(problems({ answer: "DURIAN " }).length, 1);
  assert.equal(problems({ answer: "A".repeat(16) }).length, 1);
  assert.equal(problems({ definitions: [[]] }).length, 1);
  assert.equal(problems({ definitions: [[6]] }).length, 1);
  assert.equal(problems({ definitions: [[5, 4]] }).length, 1);
  assert.equal(problems({ explanation: " " }).length, 1);
  assert.equal(validateClue(null, "2027-01-11").length, 1);
});

test("double and triple definitions", () => {
  const problems = (definitions, indicators = []) =>
    validateClue(clue("2027-01-11", { definitions, indicators }), "2027-01-11")
      .length;
  assert.equal(problems([[4, 5], [0]]), 0);
  assert.equal(problems([[4, 5], [0], [1, 2]]), 0);
  assert.equal(problems([[4], [0], [1], [2]]), 1);
  assert.equal(problems([[4, 5], []]), 1);
  assert.equal(
    problems([
      [4, 5],
      [3, 4],
    ]),
    1,
  );
  assert.equal(problems([[4, 5], [6]]), 1);
  assert.equal(problems([[4, 5], [0]], [1]), 1);
  assert.equal(problems([]), 1);
  assert.equal(problems(undefined), 1);
});

test("an &lit clue's definition is every word, indicators included", () => {
  assert.deepEqual(
    validateClue(
      clue("2027-01-11", { definitions: [[0, 1, 2, 3, 4, 5]] }),
      "2027-01-11",
    ),
    [],
  );
});

test("only editors get in", async () => {
  const { call } = setup();
  assert.equal((await call("GET", "/clues", undefined, null)).status, 401);
  assert.equal((await call("GET", "/clues", undefined, "bad")).status, 401);
  assert.equal((await call("GET", "/clues", undefined, "other")).status, 403);
  assert.deepEqual((await call("GET", "/me", undefined, "other")).body, {
    sub: "other",
    admin: false,
  });
});

test("lists published and queued clues by date", async () => {
  const { call } = setup({
    site: files("2027-01-09"),
    queue: files("2027-01-12", "2027-01-09"),
  });
  const { body } = await call("GET", "/clues");
  assert.deepEqual(
    body.clues.map((c) => [c.clue.date, c.status]),
    [
      ["2027-01-09", "published"],
      ["2027-01-12", "queued"],
    ],
  );
  assert.equal(body.firstOpenDate, "2027-01-11");
});

test("queues a clue for an open day only", async () => {
  const { call, buckets } = setup();
  const put = (date) => call("PUT", `/clues/${date}`, clue(date));
  assert.deepEqual((await put("2027-01-11")).body, { status: "queued" });
  assert.ok(buckets.queue[key("2027-01-11")]);
  assert.deepEqual(buckets.site, {});
  assert.equal((await put("2027-01-10")).status, 400);
  assert.equal((await put("2027-02-30")).status, 404);
  assert.equal(
    (await call("PUT", "/clues/2027-01-12", clue("2027-01-13"))).status,
    422,
  );
  assert.equal((await call("PUT", "/clues/2027-01-12")).status, 400);
});

test("saving a published clue updates every live copy", async () => {
  const { call, buckets } = setup({
    site: { ...files("2027-01-08", "2027-01-09"), [key("latest")]: "old" },
  });
  const edited = (date) => clue(date, { explanation: "Better" });
  await call("PUT", "/clues/2027-01-08", edited("2027-01-08"));
  assert.match(buckets.site[key("2027-01-08")], /Better/);
  assert.equal(buckets.site[key("latest")], "old");
  await call("PUT", "/clues/2027-01-09", edited("2027-01-09"));
  assert.match(buckets.site[key("latest")], /Better/);
  assert.match(buckets.queue[key("2027-01-09")], /Better/);
});

test("moves and removes queued clues, not published ones", async () => {
  const { call, buckets } = setup({
    site: files("2027-01-09"),
    queue: files("2027-01-09", "2027-01-11", "2027-01-12"),
  });
  const move = (from, to) => call("POST", `/clues/${from}/move`, { to });
  assert.equal((await move("2027-01-11", "2027-01-12")).status, 409);
  assert.equal((await move("2027-01-11", "2027-01-10")).status, 400);
  assert.equal((await move("2027-01-09", "2027-01-20")).status, 409);
  assert.equal((await move("2027-01-15", "2027-01-20")).status, 404);
  assert.equal((await move("2027-01-11", "2027-01-20")).status, 200);
  assert.equal(JSON.parse(buckets.queue[key("2027-01-20")]).date, "2027-01-20");
  assert.equal(buckets.queue[key("2027-01-11")], undefined);
  assert.equal((await call("DELETE", "/clues/2027-01-09")).status, 409);
  assert.equal((await call("DELETE", "/clues/2027-01-12")).status, 200);
  assert.equal((await call("DELETE", "/clues/2027-01-12")).status, 404);
});

test("publishes what's due, once, and nothing early", async () => {
  const { publish, buckets, announced } = setup({
    site: files("2027-01-07"),
    queue: files("2027-01-07", "2027-01-09", "2027-01-10", "2027-01-11"),
    now: "2027-01-10T00:00:05Z",
  });
  assert.deepEqual(await publish(), ["2027-01-09", "2027-01-10"]);
  assert.equal(JSON.parse(buckets.site[key("latest")]).date, "2027-01-10");
  assert.deepEqual(JSON.parse(buckets.site[key("index")]).dates, [
    "2027-01-07",
    "2027-01-09",
    "2027-01-10",
  ]);
  assert.equal(buckets.site[key("2027-01-11")], undefined);
  assert.deepEqual(await publish(), []);
  assert.deepEqual(announced, ["2027-01-10"]);
});

test("an empty day keeps the last clue up", async () => {
  const { publish, buckets, announced } = setup({ site: files("2027-01-07") });
  await publish();
  assert.equal(JSON.parse(buckets.site[key("latest")]).date, "2027-01-07");
  assert.deepEqual(announced, []);
});

test("does nothing before the first clue", async () => {
  const { publish, buckets } = setup({ queue: files("2027-02-01") });
  assert.deepEqual(await publish(), []);
  assert.deepEqual(buckets.site, {});
});

test("a clue's page has its preview", async () => {
  const site = {
    ...files("2027-01-10"),
    "index.html":
      '<head><meta property="og:title" content="Cryptic SG" /></head><div id="root">',
    "tiles/blossom.svg":
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>',
  };
  site[key("2027-01-10")] = JSON.stringify(
    clue("2027-01-10", { clue: 'Terribly "ruin ad" for $& spiky <fruit>' }),
  );
  const page = createPageHandler({
    store: { get: async (_, k) => site[k] ?? null },
    siteUrl: "https://example.com",
  });
  const get = (rawPath) => page({ rawPath });

  const { statusCode, body } = await get("/2027-01-10");
  assert.equal(statusCode, 200);
  assert.equal(body.match(/og:title/g).length, 1);
  assert.match(
    body,
    /og:title" content="Terribly &quot;ruin ad&quot; for \$&amp; spiky &lt;fruit> \(6\)"/,
  );
  assert.match(body, /content="https:\/\/example.com\/2027-01-10.png"/);
  assert.match(body, /<\/head><div id="root">/);
  assert.doesNotMatch(body, /DURIAN/);

  const picture = await get("/2027-01-10.png");
  assert.equal(picture.headers["content-type"], "image/png");
  assert.equal(
    Buffer.from(picture.body, "base64").toString("latin1", 1, 4),
    "PNG",
  );

  // A clue that isn't out: the plain page, and no picture.
  assert.equal((await get("/2027-01-11")).body, site["index.html"]);
  assert.equal((await get("/2027-01-11.png")).statusCode, 404);
});

test("lines of the picture are few and even", () => {
  assert.deepEqual(breakLines([10, 10, 10], 1, 40), [[0, 1, 2]]);
  assert.deepEqual(breakLines([100, 100, 100, 100], 10, 330), [
    [0, 1],
    [2, 3],
  ]);
  assert.equal(breakLines([50, 10], 1, 40), null);
});
