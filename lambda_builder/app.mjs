// The builder API, served through CloudFront at /api/builder/*:
//
//   GET    /api/builder/me                    -> { sub, admin }
//   GET    /api/builder/puzzles               -> { puzzles: [{ date, status }] }
//   GET    /api/builder/puzzles/DATE          -> { status, puzzle }
//   PUT    /api/builder/puzzles/DATE          <- puzzle (ipuz) -> { status }
//   DELETE /api/builder/puzzles/DATE          (queued puzzles only)
//   POST   /api/builder/puzzles/DATE/move     <- { to: DATE } (queued only)
//   GET    /api/builder/feedback?from=DATE&to=DATE  -> { feedback: [summary] }
//   DELETE /api/builder/feedback/DATE/ID
//   GET    /api/builder/clues                 -> { clues: { ANSWER: [{ date, clue }] } }
//   GET    /api/builder/wordlist              -> { url, updatedAt }
//   GET    /api/builder/wordlist/versions     -> { versions: [{ id, savedAt, current }] }
//   POST   /api/builder/wordlist/changes      <- { changes: [...] } -> { updatedAt, count }
//   POST   /api/builder/wordlist/restore      <- { versionId } -> { updatedAt, count }
//
// "published" puzzles are live on the site; "queued" ones wait in the queue
// bucket for the publish Lambda (8am Singapore time on their date). Saving
// a published puzzle updates the live copy, the queue copy, latest.json if
// it's the newest, and clears them from CloudFront's cache. Saves overwrite:
// there are no backups.
//
// The word list is private (in the queue bucket), so the builder downloads
// it through a short-lived signed link. Changes come in batches; the bucket
// keeps the versions each save replaces (the last 30), and any of them can
// be restored.
//
// Only Auth0 accounts listed in ADMINS may use it, except /me, which tells
// any logged-in account its ID (to add to ADMINS).
//
// This module has no AWS dependencies, so it can be tested with fakes; see
// index.mjs for the real storage and cache clearing.

import { createFeedbackEditor } from "@jeremyyap/shared/lambda/feedback";
import { createClueIndex } from "./clueindex.mjs";
import { validatePuzzle } from "./validate.mjs";
import { checkChanges, parseWordList, saveChanges } from "./wordlist.mjs";

const MAX_BODY_BYTES = 64 * 1024;
const DATE = String.raw`\d{4}-\d{2}-\d{2}`;

const key = (date) => `crosswords/${date}.json`;
const FEEDBACK = "/api/builder/feedback";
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

// The first date still waiting to be published. Puzzles publish at 8am in
// Singapore (UTC+8), which is midnight UTC, so it's tomorrow's date in UTC.
export function firstOpenDate(now) {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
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
 * @param {{ list(bucket: "queue"|"site"): Promise<{ key: string, etag: string }[]>,
 *           get(bucket, key): Promise<string|null>,
 *           put(bucket, key, body: string): Promise<void>,
 *           remove(bucket, key): Promise<void> }} deps.store
 * @param {import("@jeremyyap/shared/lambda/feedback").FeedbackStore} deps.feedbackStore
 * @param {(token: string) => Promise<string|null>} deps.verify  token -> sub
 * @param {(paths: string[]) => Promise<void>} deps.invalidate
 * @param {{ read(): Promise<{ text: string, etag: string }|null>,
 *           write(text: string, etag: string|null): Promise<void>,
 *           info(): Promise<{ updatedAt: Date|null }>,
 *           versions(): Promise<{ id: string, savedAt: Date, current: boolean }[]>,
 *           restore(versionId: string): Promise<boolean>,
 *           url(): Promise<string> }} deps.wordlist
 *   write rejects with err.name "PreconditionFailed" if the list changed
 *   since it was read (etag), so concurrent saves don't lose changes.
 * @param {string[]} deps.admins
 * @param {() => Date} [deps.now]
 */
export function createHandler({
  store,
  feedbackStore,
  verify,
  invalidate,
  wordlist,
  admins,
  now = () => new Date(),
}) {
  const DATE_KEY = new RegExp(`^crosswords/(${DATE})\\.json$`);

  // Puzzle dates in a bucket, with each file's ETag (it changes when the
  // file does).
  const taggedDatesIn = async (bucket) =>
    (await store.list(bucket))
      .map(({ key: k, etag }) => ({ date: DATE_KEY.exec(k)?.[1], etag }))
      .filter(({ date }) => date);

  const datesIn = async (bucket) =>
    (await taggedDatesIn(bucket)).map(({ date }) => date);

  const feedbackEditor = createFeedbackEditor(feedbackStore);
  const { pastClues } = createClueIndex(store);

  const isPublished = async (date) =>
    (await store.get("site", key(date))) !== null;

  const wordlistState = async () => {
    const { updatedAt } = await wordlist.info();
    return { updatedAt: updatedAt?.toISOString() ?? null };
  };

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

      if (path === FEEDBACK || path.startsWith(`${FEEDBACK}/`)) {
        const { status, body } = await feedbackEditor({
          method,
          path: path.slice(FEEDBACK.length),
          query: event.queryStringParameters,
        });
        return json(status, body);
      }

      if (path === "/api/builder/clues" && method === "GET") {
        const clues = {};
        for (const { date, entries } of await pastClues()) {
          for (const [answer, clue] of entries) {
            (clues[answer] ??= []).push({ date, clue });
          }
        }
        for (const list of Object.values(clues)) {
          list.sort((a, b) => b.date.localeCompare(a.date));
        }
        return json(200, { clues });
      }

      if (path === "/api/builder/wordlist" && method === "GET") {
        const state = await wordlistState();
        if (!state.updatedAt) {
          return json(404, { error: "There's no word list yet." });
        }
        return json(200, { url: await wordlist.url(), ...state });
      }

      if (path === "/api/builder/wordlist/changes" && method === "POST") {
        const body = readJson(event);
        if (body.tooLarge) {
          return json(413, { error: "Too many changes at once." });
        }
        const changes = body.value?.changes;
        const problems = checkChanges(changes);
        if (body.invalid || problems.length > 0) {
          return json(422, {
            error: "Those changes can't be saved.",
            errors: problems,
          });
        }
        const count = await saveChanges(wordlist, changes);
        if (count === null) {
          return json(404, { error: "There's no word list yet." });
        }
        return json(200, { ...(await wordlistState()), count });
      }

      if (path === "/api/builder/wordlist/versions" && method === "GET") {
        const versions = await wordlist.versions();
        return json(200, {
          versions: versions.map((v) => ({
            id: v.id,
            savedAt: v.savedAt.toISOString(),
            current: v.current,
          })),
        });
      }

      if (path === "/api/builder/wordlist/restore" && method === "POST") {
        const body = readJson(event);
        const versionId = body.value?.versionId;
        // Only versions the builder offers, not any ID at all.
        const known = (await wordlist.versions()).some(
          (v) => v.id === versionId && !v.current,
        );
        if (body.invalid || typeof versionId !== "string" || !known) {
          return json(404, { error: "That version can't be restored." });
        }
        if (!(await wordlist.restore(versionId))) {
          return json(404, { error: "That version can't be restored." });
        }
        const current = await wordlist.read();
        return json(200, {
          ...(await wordlistState()),
          count: parseWordList(current.text).size,
        });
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
