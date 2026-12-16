// The builder API, served through CloudFront at /api/builder/*:
//
//   GET    /api/builder/me                    -> { sub, admin }
//   GET    /api/builder/puzzles               -> { puzzles: [{ date, status }] }
//   GET    /api/builder/puzzles/DATE          -> { status, puzzle }
//   PUT    /api/builder/puzzles/DATE          <- puzzle (ipuz) -> { status }
//   DELETE /api/builder/puzzles/DATE          (queued puzzles only)
//   POST   /api/builder/puzzles/DATE/move     <- { to: DATE } (queued only)
//
// "published" puzzles are live on the site; "queued" ones wait in the queue
// bucket for the publish Lambda (10am Singapore time on their date). Saving
// a published puzzle updates the live copy, the queue copy, latest.json if
// it's the newest, and clears them from CloudFront's cache. Saves overwrite:
// there are no backups.
//
// Only Auth0 accounts listed in ADMINS may use it, except /me, which tells
// any logged-in account its ID (to add to ADMINS).
//
// This module has no AWS dependencies, so it can be tested with fakes; see
// index.mjs for the real storage and cache clearing.

import { validatePuzzle } from "./validate.mjs";

const MAX_BODY_BYTES = 64 * 1024;
const DATE = String.raw`\d{4}-\d{2}-\d{2}`;
// Puzzles publish at 10:00 in Singapore (UTC+8), i.e. 02:00 UTC.
const PUBLISH_HOUR_UTC = 2;

const key = (date) => `crosswords/${date}.json`;
const LATEST = "crosswords/latest.json";

const json = (statusCode, body) => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(body),
});

const isRealDate = (date) => {
  const d = new Date(`${date}T00:00:00Z`);
  return !isNaN(d) && d.toISOString().slice(0, 10) === date;
};

// The first date still waiting to be published: today until 10am in
// Singapore, tomorrow after.
export function firstOpenDate(now) {
  const shifted = new Date(now.getTime() - PUBLISH_HOUR_UTC * 3600 * 1000);
  // After 02:00 UTC today has been published, so the next is tomorrow.
  shifted.setUTCDate(shifted.getUTCDate() + 1);
  return shifted.toISOString().slice(0, 10);
}

function readJson(event) {
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body ?? "", "base64").toString("utf8")
    : (event.body ?? "");
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return { tooLarge: true };
  try {
    return { value: JSON.parse(raw) };
  } catch {
    return { invalid: true };
  }
}

/**
 * @param {object} deps
 * @param {{ list(bucket: "queue"|"site"): Promise<string[]>,
 *           get(bucket, key): Promise<string|null>,
 *           put(bucket, key, body: string): Promise<void>,
 *           remove(bucket, key): Promise<void> }} deps.store
 * @param {(token: string) => Promise<string|null>} deps.verify  token -> sub
 * @param {(paths: string[]) => Promise<void>} deps.invalidate
 * @param {string[]} deps.admins
 * @param {() => Date} [deps.now]
 */
export function createHandler({
  store,
  verify,
  invalidate,
  admins,
  now = () => new Date(),
}) {
  const datesIn = async (bucket) =>
    (await store.list(bucket))
      .map((k) => new RegExp(`^crosswords/(${DATE})\\.json$`).exec(k)?.[1])
      .filter(Boolean);

  const isPublished = async (date) =>
    (await store.get("site", key(date))) !== null;

  return async function handler(event) {
    const method = event.requestContext?.http?.method;
    const path = event.rawPath ?? "";
    const headers = event.headers ?? {};

    const token = headers["x-auth-token"];
    const sub = token ? await verify(token) : null;
    if (!sub) return json(401, { error: "Log in to use the builder." });

    if (path === "/api/builder/me" && method === "GET") {
      return json(200, { sub, admin: admins.includes(sub) });
    }
    if (!admins.includes(sub)) {
      return json(403, { error: "This account can't use the builder." });
    }

    try {
      if (path === "/api/builder/puzzles" && method === "GET") {
        const published = new Set(await datesIn("site"));
        const queued = (await datesIn("queue")).filter(
          (d) => !published.has(d),
        );
        const puzzles = [
          ...[...published].map((date) => ({ date, status: "published" })),
          ...queued.map((date) => ({ date, status: "queued" })),
        ].sort((a, b) => a.date.localeCompare(b.date));
        return json(200, { puzzles, firstOpenDate: firstOpenDate(now()) });
      }

      const match = new RegExp(`^/api/builder/puzzles/(${DATE})(/move)?$`).exec(
        path,
      );
      if (!match || !isRealDate(match[1])) {
        return json(404, { error: "Not found." });
      }
      const date = match[1];
      const isMove = Boolean(match[2]);
      const open = firstOpenDate(now());

      if (isMove) {
        if (method !== "POST") return json(405, { error: "Use POST." });
        const body = readJson(event);
        const to = body.value?.to;
        if (typeof to !== "string" || !isRealDate(to)) {
          return json(400, { error: "Expected { to: YYYY-MM-DD }." });
        }
        if (await isPublished(date)) {
          return json(409, { error: "Published puzzles can't be moved." });
        }
        const puzzle = await store.get("queue", key(date));
        if (puzzle === null) {
          return json(404, { error: `Nothing is queued for ${date}.` });
        }
        if (to < open) {
          return json(400, { error: `${to} has already been published.` });
        }
        if (
          (await store.get("queue", key(to))) !== null ||
          (await isPublished(to))
        ) {
          return json(409, { error: `${to} already has a puzzle.` });
        }
        const moved = { ...JSON.parse(puzzle), title: to };
        await store.put("queue", key(to), JSON.stringify(moved));
        await store.remove("queue", key(date));
        return json(200, { date: to, status: "queued" });
      }

      if (method === "GET") {
        const live = await store.get("site", key(date));
        const queued =
          live === null ? await store.get("queue", key(date)) : null;
        if (live === null && queued === null) {
          return json(404, { error: `There's no puzzle for ${date}.` });
        }
        return json(200, {
          status: live !== null ? "published" : "queued",
          puzzle: JSON.parse(live ?? queued),
        });
      }

      if (method === "DELETE") {
        if (await isPublished(date)) {
          return json(409, { error: "Published puzzles can't be removed." });
        }
        if ((await store.get("queue", key(date))) === null) {
          return json(404, { error: `Nothing is queued for ${date}.` });
        }
        await store.remove("queue", key(date));
        return json(200, { ok: true });
      }

      if (method === "PUT") {
        const body = readJson(event);
        if (body.tooLarge) return json(413, { error: "Puzzle too large." });
        if (body.invalid) return json(400, { error: "Expected JSON." });
        const errors = validatePuzzle(body.value, date);
        if (errors.length > 0) {
          return json(422, { error: "The puzzle isn't ready.", errors });
        }
        const text = JSON.stringify(body.value);

        if (await isPublished(date)) {
          // Live puzzle: update it everywhere players could get it.
          await store.put("site", key(date), text);
          await store.put("queue", key(date), text);
          const paths = [`/${key(date)}`];
          const newest = (await datesIn("site")).sort().at(-1);
          if (newest === date) {
            await store.put("site", LATEST, text);
            paths.push(`/${LATEST}`);
          }
          await invalidate(paths);
          return json(200, { status: "published" });
        }

        if (date < open) {
          return json(400, {
            error: `${date} has passed without a puzzle, so it can't be scheduled.`,
          });
        }
        await store.put("queue", key(date), text);
        return json(200, { status: "queued" });
      }

      return json(405, { error: "Method not allowed." });
    } catch (err) {
      console.error("builder error:", err.name, err.message);
      return json(500, { error: "Something went wrong. Try again." });
    }
  };
}
