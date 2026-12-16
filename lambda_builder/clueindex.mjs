// The clue index: every published and queued puzzle's answers and clues,
// kept in the queue bucket so they needn't all be read each time. Used by
// the builder API (app.mjs) and the command line (cli.mjs).
//
// store is the same as app.mjs's: list(bucket) -> [{ key, etag }],
// get(bucket, key) -> text or null, put(bucket, key, body).

import { cluesOf } from "./clues.mjs";

// Bump the version when the format or cluesOf changes, so it's rebuilt.
export const CLUE_INDEX = "index/clues.json";
export const CLUE_INDEX_VERSION = 1;

const DATE_KEY = /^crosswords\/(\d{4}-\d{2}-\d{2})\.json$/;
const key = (date) => `crosswords/${date}.json`;

export function createClueIndex(store) {
  // Puzzle dates in a bucket, with each file's ETag (it changes when the
  // file does).
  const taggedDatesIn = async (bucket) =>
    (await store.list(bucket))
      .map(({ key: k, etag }) => ({ date: DATE_KEY.exec(k)?.[1], etag }))
      .filter(({ date }) => date);

  // Gets many keys at once, a few at a time.
  const getAll = async (bucket, keys) => {
    const results = new Array(keys.length);
    let next = 0;
    const worker = async () => {
      while (next < keys.length) {
        const i = next++;
        results[i] = await store.get(bucket, keys[i]);
      }
    };
    await Promise.all(Array.from({ length: 24 }, worker));
    return results;
  };

  // Every published and queued puzzle's answers and clues. Reading all the
  // puzzles gets slow as the archive grows, so the results are kept in
  // CLUE_INDEX with each file's ETag, and only new or changed puzzles are
  // read again.
  const pastClues = async () => {
    const [site, queue] = await Promise.all([
      taggedDatesIn("site"),
      taggedDatesIn("queue"),
    ]);
    const published = new Set(site.map(({ date }) => date));
    const sources = [
      ...site.map((s) => ({ ...s, bucket: "site" })),
      ...queue
        .filter(({ date }) => !published.has(date))
        .map((s) => ({ ...s, bucket: "queue" })),
    ];

    const cached = await readClueIndex();
    const id = ({ bucket, date }) => `${bucket}:${date}`;
    const stale = sources.filter(
      (s) => !s.etag || cached[id(s)]?.etag !== s.etag,
    );
    const fresh = await Promise.all(
      ["site", "queue"].map(async (bucket) => {
        const mine = stale.filter((s) => s.bucket === bucket);
        const got = await getAll(
          bucket,
          mine.map(({ date }) => key(date)),
        );
        return mine.map((s, i) => [s, got[i]]);
      }),
    );

    const entries = {};
    for (const s of sources) {
      const hit = cached[id(s)];
      if (hit && s.etag && hit.etag === s.etag) entries[id(s)] = hit;
    }
    for (const [s, text] of fresh.flat()) {
      if (text === null) continue;
      let answers = [];
      try {
        answers = cluesOf(JSON.parse(text)).map(({ answer, clue }) => [
          answer,
          clue,
        ]);
      } catch {
        // Unreadable puzzles have no clues to offer.
      }
      entries[id(s)] = { date: s.date, etag: s.etag ?? null, entries: answers };
    }

    const changed =
      stale.length > 0 ||
      Object.keys(cached).length !== Object.keys(entries).length;
    if (changed) {
      try {
        await store.put(
          "queue",
          CLUE_INDEX,
          JSON.stringify({ version: CLUE_INDEX_VERSION, puzzles: entries }),
        );
      } catch (err) {
        // The index only saves time; the answer is still right without it.
        console.log("couldn't save the clue index:", err.name ?? err.message);
      }
    }
    return Object.values(entries);
  };

  const readClueIndex = async () => {
    try {
      const text = await store.get("queue", CLUE_INDEX);
      const index = text ? JSON.parse(text) : null;
      return index?.version === CLUE_INDEX_VERSION ? index.puzzles : {};
    } catch (err) {
      console.log("couldn't read the clue index:", err.name ?? err.message);
      return {};
    }
  };

  return { pastClues };
}
