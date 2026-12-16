// The word list in memory, indexed for crossword patterns.
//
// Each line of the list is "WORD;score". Scores run 0-100: 50+ is clean,
// 40s are fine, lower ones aren't suggested, and 0 means never use.
//
// For each word length, every (position, letter) pair has a bitset of the
// words with that letter there, so matching a pattern like C?T?? is a few
// ANDs over small arrays rather than a scan of the whole list.

export const MIN_SUGGEST_SCORE = 40;
export const DEFAULT_NEW_SCORE = 50;

export const scoreLabel = (score: number | undefined) =>
  score === undefined
    ? "not in list"
    : score === 0
      ? "never use"
      : score >= 50
        ? `${score} · clean`
        : score >= MIN_SUGGEST_SCORE
          ? `${score} · fine`
          : `${score} · not suggested`;

const A = 65;

// A pattern is one entry per square: a letter, or "" for an empty square.
export type Pattern = string[];

type LengthIndex = {
  words: string[];
  scores: Uint8Array;
  // bits[position * 26 + letter] is a bitset over `words`.
  bits: Uint32Array[];
  blocks: number;
};

export function parseWordList(text: string): Map<string, number> {
  const scores = new Map<string, number>();
  for (const line of text.split("\n")) {
    const [word, score] = line.trim().split(";");
    if (word && /^[A-Z]+$/.test(word)) {
      const n = Number.parseInt(score, 10);
      scores.set(word, Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0);
    }
  }
  return scores;
}

export function serializeWordList(scores: Map<string, number>): string {
  return (
    [...scores.keys()]
      .sort()
      .map((word) => `${word};${scores.get(word)}`)
      .join("\n") + "\n"
  );
}

const popcount = (n: number) => {
  n -= (n >>> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

export class WordIndex {
  readonly scores: Map<string, number>;
  readonly minScore: number;
  private byLength = new Map<number, LengthIndex>();

  constructor(scores: Map<string, number>, minScore = MIN_SUGGEST_SCORE) {
    this.scores = scores;
    this.minScore = minScore;
  }

  static fromText(text: string, minScore = MIN_SUGGEST_SCORE) {
    return new WordIndex(parseWordList(text), minScore);
  }

  score(word: string): number | undefined {
    return this.scores.get(word);
  }

  // Changes a word's score (adding it if new), or removes it with null.
  set(word: string, score: number | null) {
    if (score === null) {
      this.scores.delete(word);
    } else {
      this.scores.set(word, score);
    }
    this.byLength.delete(word.length);
  }

  private index(length: number): LengthIndex {
    let index = this.byLength.get(length);
    if (index) {
      return index;
    }
    const entries: [string, number][] = [];
    for (const [word, score] of this.scores) {
      if (word.length === length && score >= this.minScore) {
        entries.push([word, score]);
      }
    }
    // Best first, so matches come out in order.
    entries.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    const blocks = Math.ceil(entries.length / 32);
    const bits = Array.from(
      { length: length * 26 },
      () => new Uint32Array(blocks),
    );
    entries.forEach(([word], i) => {
      const bit = 1 << (i & 31);
      const block = i >>> 5;
      for (let p = 0; p < length; p++) {
        bits[p * 26 + word.charCodeAt(p) - A][block] |= bit;
      }
    });
    index = {
      words: entries.map(([word]) => word),
      scores: Uint8Array.from(entries, ([, score]) => score),
      bits,
      blocks,
    };
    this.byLength.set(length, index);
    return index;
  }

  // The bitset of words fitting the pattern, or null if every word fits.
  private filter(pattern: Pattern): {
    index: LengthIndex;
    set: Uint32Array | null;
  } {
    const index = this.index(pattern.length);
    let set: Uint32Array | null = null;
    pattern.forEach((letter, p) => {
      if (!letter) {
        return;
      }
      const code = letter.charCodeAt(0) - A;
      if (code < 0 || code >= 26) {
        set = new Uint32Array(index.blocks);
        return;
      }
      const bits = index.bits[p * 26 + code];
      if (set === null) {
        set = bits.slice();
      } else {
        for (let b = 0; b < index.blocks; b++) {
          set[b] &= bits[b];
        }
      }
    });
    return { index, set };
  }

  count(pattern: Pattern): number {
    const { index, set } = this.filter(pattern);
    if (set === null) {
      return index.words.length;
    }
    let total = 0;
    for (const block of set as Uint32Array) {
      if (block) total += popcount(block);
    }
    return total;
  }

  hasMatch(pattern: Pattern): boolean {
    const { index, set } = this.filter(pattern);
    if (set === null) {
      return index.words.length > 0;
    }
    return (set as Uint32Array).some((block) => block !== 0);
  }

  // Words fitting the pattern, best first, up to `limit`.
  matches(pattern: Pattern, limit = Infinity): string[] {
    const { index, set } = this.filter(pattern);
    if (set === null) {
      return index.words.slice(0, limit);
    }
    const found: string[] = [];
    const bits = set as Uint32Array;
    for (let b = 0; b < index.blocks && found.length < limit; b++) {
      let block = bits[b];
      while (block && found.length < limit) {
        const low = block & -block;
        found.push(index.words[(b << 5) + 31 - Math.clz32(low)]);
        block ^= low;
      }
    }
    return found;
  }
}
