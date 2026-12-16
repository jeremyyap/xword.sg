// Fills a grid's empty squares from the word list.
//
// A depth-first search that always works on the answer with the fewest
// candidates, and after each word checks that every crossing answer can
// still be filled. Candidates go best-score first with a little noise, and
// the search restarts with a fresh shuffle when it bogs down, until it
// finds a fill or runs out of time.

import type { Pattern, WordIndex } from "./words";

export type FillSlot = { cells: [number, number][] };

export type FillResult =
  | { ok: true; letters: string[][]; words: number }
  | { ok: false; reason: string };

type Options = {
  timeLimitMs?: number;
  // How many candidates each answer may try before backing up, per restart.
  breadth?: number;
  // Words to steer away from (e.g. those in fills already shown), so each
  // new fill differs. They can still be used where nothing else fits.
  avoid?: Set<string>;
  random?: () => number;
  now?: () => number;
};

// Enough to rank an avoided word below any fresh word that's suggested.
const AVOID_PENALTY = 25;

class OutOfTime extends Error {}
class GiveUp extends Error {}

export function autofill(
  index: WordIndex,
  grid: string[][], // letters, "" for empty, "#" for blocks
  slots: FillSlot[],
  {
    timeLimitMs = 10_000,
    breadth = 12,
    avoid = new Set(),
    random = Math.random,
    now = () => performance.now(),
  }: Options = {},
): FillResult {
  const letters = grid.map((row) => [...row]);
  const pattern = (slot: FillSlot): Pattern =>
    slot.cells.map(([r, c]) => letters[r][c]);
  const isFull = (slot: FillSlot) =>
    slot.cells.every(([r, c]) => letters[r][c]);
  const word = (slot: FillSlot) =>
    slot.cells.map(([r, c]) => letters[r][c]).join("");

  // Which slots cross each square.
  const crossing = new Map<string, number[]>();
  slots.forEach((slot, i) =>
    slot.cells.forEach(([r, c]) => {
      const key = `${r},${c}`;
      crossing.set(key, [...(crossing.get(key) ?? []), i]);
    }),
  );

  const used = new Set<string>();
  for (const slot of slots) {
    if (isFull(slot)) used.add(word(slot));
  }
  const open = slots
    .map((slot, i) => (isFull(slot) ? -1 : i))
    .filter((i) => i >= 0);
  if (open.length === 0) {
    return { ok: false, reason: "There are no empty squares to fill." };
  }
  for (const i of open) {
    if (!index.hasMatch(pattern(slots[i]))) {
      return {
        ok: false,
        reason: `Nothing in the word list fits ${pattern(slots[i])
          .map((l) => l || "?")
          .join("")}.`,
      };
    }
  }

  const start = now();
  let nodes = 0;
  let nodeLimit = 2_000;

  function search(): boolean {
    if (++nodes > nodeLimit) throw new GiveUp();
    if ((nodes & 255) === 0 && now() - start > timeLimitMs)
      throw new OutOfTime();

    // The most constrained answer still open.
    let best = -1;
    let bestCount = Infinity;
    for (const i of open) {
      if (isFull(slots[i])) continue;
      const count = index.count(pattern(slots[i]));
      if (count < bestCount) {
        best = i;
        bestCount = count;
        if (count === 0) return false;
      }
    }
    if (best < 0) return true; // everything is filled

    const slot = slots[best];
    const candidates = index
      .matches(pattern(slot), 400)
      .filter((w) => !used.has(w))
      .map((w) => ({
        w,
        key: index.rank(w) + random() * 3 - (avoid.has(w) ? AVOID_PENALTY : 0),
      }))
      .sort((a, b) => b.key - a.key)
      .slice(0, breadth)
      .map(({ w }) => w);

    for (const candidate of candidates) {
      // Place it, remembering which squares were empty.
      const placed: [number, number][] = [];
      slot.cells.forEach(([r, c], k) => {
        if (!letters[r][c]) {
          letters[r][c] = candidate[k];
          placed.push([r, c]);
        }
      });
      const added = [candidate];
      used.add(candidate);

      // Every crossing answer must still be possible, and any it completes
      // must be a word not already in the grid.
      let ok = true;
      for (const [r, c] of placed) {
        for (const other of crossing.get(`${r},${c}`) ?? []) {
          if (other === best) continue;
          const crossingSlot = slots[other];
          if (isFull(crossingSlot)) {
            const w = word(crossingSlot);
            if (used.has(w) || !index.hasMatch(pattern(crossingSlot))) {
              ok = false;
            } else {
              used.add(w);
              added.push(w);
            }
          } else if (!index.hasMatch(pattern(crossingSlot))) {
            ok = false;
          }
          if (!ok) break;
        }
        if (!ok) break;
      }

      if (ok && search()) return true;

      for (const [r, c] of placed) letters[r][c] = "";
      for (const w of added) used.delete(w);
    }
    return false;
  }

  // Restart with a fresh shuffle and a bigger budget each time.
  for (;;) {
    nodes = 0;
    try {
      if (search()) {
        return { ok: true, letters, words: open.length };
      }
      // The whole (limited) tree failed: widen it and try again.
      if (breadth >= 400) {
        return {
          ok: false,
          reason: "No fill found with these letters and blocks.",
        };
      }
      breadth = Math.min(breadth * 2, 400);
    } catch (err) {
      if (err instanceof OutOfTime) {
        return {
          ok: false,
          reason:
            "No fill found in time. Try adding a few letters or blocks, or a smaller area.",
        };
      }
      if (!(err instanceof GiveUp)) throw err;
    }
    // Undo the attempt (keep the original letters).
    grid.forEach((row, r) => row.forEach((l, c) => (letters[r][c] = l)));
    used.clear();
    for (const slot of slots) {
      if (isFull(slot)) used.add(word(slot));
    }
    nodeLimit = Math.min(nodeLimit * 1.5, 2e6);
    if (now() - start > timeLimitMs) {
      return {
        ok: false,
        reason:
          "No fill found in time. Try adding a few letters or blocks, or a smaller area.",
      };
    }
  }
}

export type FillList =
  // Every possible fill, best first (by the average score of the answers
  // it completes).
  | { complete: true; fills: string[][][] }
  // Too many to list (more than `limit`), or out of time: use autofill's
  // sampling instead.
  | { complete: false; timedOut: boolean };

// Lists every fill of the empty squares, when there are few enough. Unlike
// autofill there are no shortcuts: every candidate of every answer is
// tried, so an empty list means no fill exists (from words at the index's
// minimum score).
export function listFills(
  index: WordIndex,
  grid: string[][],
  slots: FillSlot[],
  {
    limit = 1000,
    timeLimitMs = 1000,
    now = () => performance.now(),
  }: { limit?: number; timeLimitMs?: number; now?: () => number } = {},
): FillList {
  const letters = grid.map((row) => [...row]);
  const pattern = (slot: FillSlot): Pattern =>
    slot.cells.map(([r, c]) => letters[r][c]);
  const isFull = (slot: FillSlot) =>
    slot.cells.every(([r, c]) => letters[r][c]);
  const word = (slot: FillSlot) =>
    slot.cells.map(([r, c]) => letters[r][c]).join("");

  const crossing = new Map<string, number[]>();
  slots.forEach((slot, i) =>
    slot.cells.forEach(([r, c]) => {
      const key = `${r},${c}`;
      crossing.set(key, [...(crossing.get(key) ?? []), i]);
    }),
  );
  const used = new Set<string>();
  for (const slot of slots) {
    if (isFull(slot)) used.add(word(slot));
  }
  const open = slots
    .map((slot, i) => (isFull(slot) ? -1 : i))
    .filter((i) => i >= 0);
  if (open.length === 0) return { complete: true, fills: [] };

  const found: { letters: string[][]; score: number }[] = [];
  const start = now();
  let steps = 0;
  let timedOut = false;

  // false: stop (too many fills, or out of time).
  function search(): boolean {
    if ((++steps & 255) === 0 && now() - start > timeLimitMs) {
      timedOut = true;
      return false;
    }
    let best = -1;
    let bestCount = Infinity;
    for (const i of open) {
      if (isFull(slots[i])) continue;
      const count = index.count(pattern(slots[i]));
      if (count < bestCount) {
        best = i;
        bestCount = count;
        if (count === 0) return true; // dead end; keep going elsewhere
      }
    }
    if (best < 0) {
      // Complete: score it by the answers it filled in.
      const total = open.reduce(
        (sum, i) => sum + index.rank(word(slots[i])),
        0,
      );
      found.push({
        letters: letters.map((row) => [...row]),
        score: total / open.length,
      });
      return found.length <= limit;
    }

    const slot = slots[best];
    for (const candidate of index.matches(pattern(slot))) {
      if (used.has(candidate)) continue;
      const placed: [number, number][] = [];
      slot.cells.forEach(([r, c], k) => {
        if (!letters[r][c]) {
          letters[r][c] = candidate[k];
          placed.push([r, c]);
        }
      });
      const added = [candidate];
      used.add(candidate);

      let ok = true;
      for (const [r, c] of placed) {
        for (const other of crossing.get(`${r},${c}`) ?? []) {
          if (other === best) continue;
          const crossingSlot = slots[other];
          if (isFull(crossingSlot)) {
            const w = word(crossingSlot);
            if (used.has(w) || !index.hasMatch(pattern(crossingSlot))) {
              ok = false;
            } else {
              used.add(w);
              added.push(w);
            }
          } else if (!index.hasMatch(pattern(crossingSlot))) {
            ok = false;
          }
          if (!ok) break;
        }
        if (!ok) break;
      }

      const keepGoing = !ok || search();
      for (const [r, c] of placed) letters[r][c] = "";
      for (const w of added) used.delete(w);
      if (!keepGoing) return false;
    }
    return true;
  }

  if (!search()) return { complete: false, timedOut };
  found.sort((a, b) => b.score - a.score);
  return { complete: true, fills: found.map((f) => f.letters) };
}

// Can the grid's empty squares still all be filled? true or false when the
// search settles it, null if it runs out of time. It stops at the first
// fill, and proves "no" only by trying every candidate, as listFills does.
export function canFill(
  index: WordIndex,
  grid: string[][],
  slots: FillSlot[],
  timeLimitMs: number,
  now?: () => number,
): boolean | null {
  if (grid.every((row) => row.every((letter) => letter !== ""))) return true;
  const result = listFills(index, grid, slots, { limit: 0, timeLimitMs, now });
  if (result.complete) return false; // the search ended with no fill
  return result.timedOut ? null : true;
}
