// The editor API, served through CloudFront at /api/editor/*:
//
//   GET    /api/editor/me                 -> { sub, admin }
//   GET    /api/editor/clues              -> { clues: [{ status, clue }], firstOpenDate }
//   PUT    /api/editor/clues/DATE         <- clue -> { status }
//   DELETE /api/editor/clues/DATE         (queued clues only)
//   POST   /api/editor/clues/DATE/move    <- { to: DATE } (queued only)
//
// "published" clues are live on the site; "queued" ones wait in the queue
// bucket for the publisher (10am Singapore time on their date). Saving a
// published clue updates the live copy, the queue copy and, if it's the
// newest, latest.json. Players get it within a minute or so.
//
// Only Auth0 accounts listed in ADMINS may use it, except /me, which tells
// any logged-in account its ID (to add to ADMINS).
//
// This module has no AWS dependencies, so it can be tested with fakes; see
// index.mjs for the real storage.

import { validateClue } from "./clue.mjs";
import { datesIn, firstOpenDate, key, LATEST } from "./schedule.mjs";

const MAX_BODY_BYTES = 16 * 1024;
const CLUE_PATH = /^\/api\/editor\/clues\/(\d{4}-\d{2}-\d{2})(\/move)?$/;

const json = (statusCode, body) => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(body),
});

const isRealDate = (date) => {
  const d = new Date(`${date}T00:00:00Z`);
  return !isNaN(d) && d.toISOString().slice(0, 10) === date;
};

// The request's JSON, or undefined if it's too large or isn't JSON.
function readJson(event) {
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body ?? "", "base64").toString("utf8")
    : (event.body ?? "");
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/**
 * @param {object} deps
 * @param {import("./store.mjs").Store} deps.store
 * @param {(token: string) => Promise<string|null>} deps.verify  token -> sub
 * @param {string[]} deps.admins
 * @param {() => Date} [deps.now]
 */
export function createHandler({
  store,
  verify,
  admins,
  now = () => new Date(),
}) {
  const has = async (bucket, date) =>
    (await store.get(bucket, key(date))) !== null;

  const listClues = async () => {
    const live = await datesIn(store, "site");
    const queued = (await datesIn(store, "queue")).filter(
      (date) => !live.includes(date),
    );
    const read = (bucket, status) => async (date) => ({
      status,
      clue: JSON.parse(await store.get(bucket, key(date))),
    });
    const clues = await Promise.all([
      ...live.map(read("site", "published")),
      ...queued.map(read("queue", "queued")),
    ]);
    return clues.sort((a, b) => a.clue.date.localeCompare(b.clue.date));
  };

  const move = async (date, to) => {
    if (typeof to !== "string" || !isRealDate(to)) {
      return json(400, { error: "Expected { to: YYYY-MM-DD }." });
    }
    if (await has("site", date)) {
      return json(409, { error: "Published clues can't be moved." });
    }
    const queued = await store.get("queue", key(date));
    if (queued === null) {
      return json(404, { error: `Nothing is queued for ${date}.` });
    }
    if (to < firstOpenDate(now())) {
      return json(400, { error: `${to} has already passed.` });
    }
    if ((await has("queue", to)) || (await has("site", to))) {
      return json(409, { error: `${to} already has a clue.` });
    }
    const moved = { ...JSON.parse(queued), date: to };
    await store.put("queue", key(to), JSON.stringify(moved));
    await store.remove("queue", key(date));
    return json(200, { status: "queued" });
  };

  const remove = async (date) => {
    if (await has("site", date)) {
      return json(409, { error: "Published clues can't be removed." });
    }
    if (!(await has("queue", date))) {
      return json(404, { error: `Nothing is queued for ${date}.` });
    }
    await store.remove("queue", key(date));
    return json(200, { ok: true });
  };

  const save = async (date, clue) => {
    if (clue === undefined) {
      return json(400, { error: "Expected a clue as JSON, up to 16 KB." });
    }
    const errors = validateClue(clue, date);
    if (errors.length > 0) {
      return json(422, { error: "The clue isn't ready.", errors });
    }
    const text = JSON.stringify(clue);
    if (await has("site", date)) {
      await store.put("queue", key(date), text);
      await store.put("site", key(date), text);
      if ((await datesIn(store, "site")).at(-1) === date) {
        await store.put("site", LATEST, text);
      }
      return json(200, { status: "published" });
    }
    if (date < firstOpenDate(now())) {
      return json(400, {
        error: `${date} has passed without a clue, so it can't be scheduled.`,
      });
    }
    await store.put("queue", key(date), text);
    return json(200, { status: "queued" });
  };

  return async function handler(event) {
    const method = event.requestContext?.http?.method;
    const path = event.rawPath ?? "";

    const token = event.headers?.["x-auth-token"];
    const sub = token ? await verify(token) : null;
    if (!sub) return json(401, { error: "Log in to use the editor." });

    if (path === "/api/editor/me" && method === "GET") {
      return json(200, { sub, admin: admins.includes(sub) });
    }
    if (!admins.includes(sub)) {
      return json(403, { error: "This account can't use the editor." });
    }

    try {
      if (path === "/api/editor/clues" && method === "GET") {
        return json(200, {
          clues: await listClues(),
          firstOpenDate: firstOpenDate(now()),
        });
      }
      const [, date, isMove] = CLUE_PATH.exec(path) ?? [];
      if (!date || !isRealDate(date)) {
        return json(404, { error: "Not found." });
      }
      if (isMove && method === "POST") {
        return await move(date, readJson(event)?.to);
      }
      if (!isMove && method === "PUT") {
        return await save(date, readJson(event));
      }
      if (!isMove && method === "DELETE") {
        return await remove(date);
      }
      return json(405, { error: "Method not allowed." });
    } catch (err) {
      console.error("editor error:", err.name, err.message);
      return json(500, { error: "Something went wrong. Try again." });
    }
  };
}
