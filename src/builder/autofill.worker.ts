// Runs autofill off the main thread, so the page stays responsive. Keeps its
// own copy of the word list, kept in step with the builder's edits.
import { autofill, canFill, type FillSlot, listFills } from "./autofill";
import { parseWordList, WordIndex } from "./words";

export type WorkerRequest =
  | { type: "load"; text: string }
  | { type: "set"; word: string; score: number | null }
  | { type: "penalties"; penalties: [string, number][] }
  | {
      type: "fill";
      id: number;
      grid: string[][];
      slots: FillSlot[];
      minScore: number;
      avoid?: string[];
    }
  | {
      // Which words, placed in `cells`, still leave a fill of the grid.
      type: "check";
      id: number;
      grid: string[][];
      slots: FillSlot[];
      minScore: number;
      cells: [number, number][];
      words: string[];
      // Per word; the grid as it is (`base`) gets four times as long.
      timeLimitMs: number;
      base: boolean;
    }
  | {
      type: "list";
      id: number;
      grid: string[][];
      slots: FillSlot[];
      minScore: number;
    };

let scores = new Map<string, number>();
let penalties = new Map<string, number>();
const indexes = new Map<number, WordIndex>();

const indexFor = (minScore: number) => {
  let index = indexes.get(minScore);
  if (!index) {
    index = new WordIndex(scores, minScore);
    index.setPenalties(penalties);
    indexes.set(minScore, index);
  }
  return index;
};

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (message.type === "load") {
    scores = parseWordList(message.text);
    indexes.clear();
  } else if (message.type === "penalties") {
    penalties = new Map(message.penalties);
    for (const index of indexes.values()) index.setPenalties(penalties);
  } else if (message.type === "set") {
    // Every index shares `scores`; set() also drops each one's stale part.
    const [first, ...rest] = [...indexes.values()];
    if (first) {
      first.set(message.word, message.score);
      for (const index of rest) index.set(message.word, message.score);
    } else if (message.score === null) {
      scores.delete(message.word);
    } else {
      scores.set(message.word, message.score);
    }
  } else if (message.type === "fill") {
    const result = autofill(
      indexFor(message.minScore),
      message.grid,
      message.slots,
      { avoid: new Set(message.avoid ?? []) },
    );
    self.postMessage({ id: message.id, result });
  } else if (message.type === "check") {
    const index = indexFor(message.minScore);
    const { grid, slots, cells, words, timeLimitMs } = message;
    // If the grid can't be filled as it is, no word is to blame.
    const base = message.base
      ? canFill(index, grid, slots, timeLimitMs * 4)
      : null;
    const results =
      base === false
        ? words.map(() => null)
        : words.map((word) => {
            const letters = grid.map((row) => [...row]);
            cells.forEach(([r, c], k) => (letters[r][c] = word[k]));
            return canFill(index, letters, slots, timeLimitMs);
          });
    self.postMessage({ id: message.id, result: { base, results } });
  } else if (message.type === "list") {
    const result = listFills(
      indexFor(message.minScore),
      message.grid,
      message.slots,
    );
    self.postMessage({ id: message.id, result });
  }
};
