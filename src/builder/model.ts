// The builder's model of a puzzle being built, and its conversion to and
// from ipuz, the format the site publishes (see IpuzData).
import type { CellData, IpuzData } from "../CrosswordData";

export const MIN_SIZE = 3;
export const MAX_SIZE = 15;
// The API's limit too (lambda_builder/validate.mjs).
export const MAX_EXPLANATION_LENGTH = 300;
export const DEFAULT_AUTHOR = "Jeremy Yap";

export type Cell = {
  block: boolean;
  // One uppercase letter, or "" while unfilled.
  letter: string;
  circle: boolean;
};

export type Direction = "across" | "down";

export type Draft = {
  id: string;
  // The publish date, YYYY-MM-DD, or "" until one is chosen.
  title: string;
  author: string;
  width: number;
  height: number;
  cells: Cell[][];
  // Clue text by slot key (see slotKey), so a clue stays with its answer
  // when blocks elsewhere renumber the grid.
  clues: Record<string, string>;
  // The "Did you know?" line shown after the solve. Drafts from before it was
  // added don't have one.
  explanation?: string;
  // Blocks are mirrored through the centre (180° rotation).
  symmetric: boolean;
  updatedAt: number;
  // The copy on the server this draft was opened from or last saved as, if
  // any: what Save compares against and where it saves back to.
  source?: DraftSource;
};

export type DraftSource = {
  date: string;
  status: "published" | "queued";
  puzzle: IpuzData;
};

export type Slot = {
  key: string;
  direction: Direction;
  number: number;
  row: number;
  col: number;
  length: number;
  cells: Array<[number, number]>;
};

export type Numbering = {
  // The clue number printed in each cell, or 0.
  numbers: number[][];
  across: Slot[];
  down: Slot[];
};

export const slotKey = (direction: Direction, row: number, col: number) =>
  `${direction}:${row},${col}`;

const newId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// author: blank for public visitors; the editors' default otherwise.
export function newDraft(
  width: number,
  height: number,
  author = DEFAULT_AUTHOR,
): Draft {
  return {
    id: newId(),
    title: "",
    author,
    width,
    height,
    cells: Array.from({ length: height }, () =>
      Array.from({ length: width }, () => ({
        block: false,
        letter: "",
        circle: false,
      })),
    ),
    clues: {},
    symmetric: true,
    updatedAt: Date.now(),
  };
}

const isOpen = (cells: Cell[][], row: number, col: number) =>
  row >= 0 &&
  row < cells.length &&
  col >= 0 &&
  col < cells[0].length &&
  !cells[row][col].block;

// Standard numbering: a cell gets a number when it starts an across or down
// answer of two or more letters, counting left to right, top to bottom.
export function numberGrid(cells: Cell[][]): Numbering {
  const height = cells.length;
  const width = cells[0].length;
  const numbers = cells.map((row) => row.map(() => 0));
  const across: Slot[] = [];
  const down: Slot[] = [];
  let next = 1;

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (!isOpen(cells, row, col)) {
        continue;
      }
      const startsAcross =
        !isOpen(cells, row, col - 1) && isOpen(cells, row, col + 1);
      const startsDown =
        !isOpen(cells, row - 1, col) && isOpen(cells, row + 1, col);
      if (!startsAcross && !startsDown) {
        continue;
      }
      const number = next++;
      numbers[row][col] = number;
      if (startsAcross) {
        const slotCells: Array<[number, number]> = [];
        for (let c = col; isOpen(cells, row, c); c++) {
          slotCells.push([row, c]);
        }
        across.push({
          key: slotKey("across", row, col),
          direction: "across",
          number,
          row,
          col,
          length: slotCells.length,
          cells: slotCells,
        });
      }
      if (startsDown) {
        const slotCells: Array<[number, number]> = [];
        for (let r = row; isOpen(cells, r, col); r++) {
          slotCells.push([r, col]);
        }
        down.push({
          key: slotKey("down", row, col),
          direction: "down",
          number,
          row,
          col,
          length: slotCells.length,
          cells: slotCells,
        });
      }
    }
  }
  return { numbers, across, down };
}

// The slot through a cell in one direction, if any.
export function slotAt(
  numbering: Numbering,
  row: number,
  col: number,
  direction: Direction,
): Slot | null {
  const slots = direction === "across" ? numbering.across : numbering.down;
  return (
    slots.find((slot) => slot.cells.some(([r, c]) => r === row && c === col)) ??
    null
  );
}

export const slotPattern = (cells: Cell[][], slot: Slot) =>
  slot.cells.map(([r, c]) => cells[r][c].letter || "·").join("");

export const slotAnswer = (cells: Cell[][], slot: Slot) =>
  slot.cells.map(([r, c]) => cells[r][c].letter).join("");

// Toggles a block, and its mirror cell when the draft is symmetric. A cell
// that becomes a block loses its letter and circle.
export function toggleBlock(draft: Draft, row: number, col: number): Draft {
  const block = !draft.cells[row][col].block;
  const targets: Array<[number, number]> = [[row, col]];
  if (draft.symmetric) {
    targets.push([draft.height - 1 - row, draft.width - 1 - col]);
  }
  const cells = draft.cells.map((r) => r.slice());
  for (const [r, c] of targets) {
    cells[r][c] = block
      ? { block: true, letter: "", circle: false }
      : { ...cells[r][c], block: false };
  }
  return { ...draft, cells };
}

export function updateCell(
  draft: Draft,
  row: number,
  col: number,
  change: Partial<Cell>,
): Draft {
  const cells = draft.cells.slice();
  cells[row] = cells[row].slice();
  cells[row][col] = { ...cells[row][col], ...change };
  return { ...draft, cells };
}

export function toIpuz(draft: Draft): IpuzData {
  const { numbers, across, down } = numberGrid(draft.cells);
  const puzzle: CellData[][] = draft.cells.map((row, r) =>
    row.map((cell, c) => {
      if (cell.block) {
        return "#";
      }
      return cell.circle
        ? { cell: numbers[r][c], style: { shapebg: "circle" } }
        : numbers[r][c];
    }),
  );
  const solution = draft.cells.map((row) =>
    row.map((cell) => (cell.block ? "#" : cell.letter)),
  );
  const clues = (slots: Slot[]) =>
    slots.map((slot): [number, string] => [
      slot.number,
      (draft.clues[slot.key] ?? "").trim(),
    ]);
  const explanation = draft.explanation?.trim();
  return {
    version: "http://ipuz.org/v2",
    kind: ["http://ipuz.org/crossword#1"],
    origin: "Xword SG builder",
    title: draft.title,
    author: draft.author,
    block: "#",
    empty: "0",
    dimensions: { width: draft.width, height: draft.height },
    puzzle,
    solution,
    clues: { Across: clues(across), Down: clues(down) },
    ...(explanation && { explanation }),
  };
}

export class IpuzError extends Error {}

export function fromIpuz(ipuz: unknown): Draft {
  const data = ipuz as Partial<IpuzData>;
  const width = data?.dimensions?.width;
  const height = data?.dimensions?.height;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    !Array.isArray(data.puzzle) ||
    !Array.isArray(data.solution) ||
    data.puzzle.length !== height ||
    data.solution.length !== height
  ) {
    throw new IpuzError("This isn't a crossword in ipuz format.");
  }
  if (width! > MAX_SIZE || height! > MAX_SIZE) {
    throw new IpuzError(`Grids can be at most ${MAX_SIZE}×${MAX_SIZE}.`);
  }
  const block = data.block ?? "#";
  const cells: Cell[][] = data.puzzle.map((row, r) => {
    if (!Array.isArray(row) || row.length !== width) {
      throw new IpuzError(`Row ${r + 1} has the wrong length.`);
    }
    return row.map((cell, c) => {
      const answer = data.solution![r]?.[c];
      if (cell === block || answer === block || cell === null) {
        return { block: true, letter: "", circle: false };
      }
      const letter =
        typeof answer === "string" ? answer.toUpperCase().slice(0, 1) : "";
      const circle =
        typeof cell === "object" && cell?.style?.shapebg === "circle";
      return {
        block: false,
        letter: /^[A-Z]$/.test(letter) ? letter : "",
        circle,
      };
    });
  });

  const draft: Draft = {
    ...newDraft(width!, height!),
    title: typeof data.title === "string" ? data.title : "",
    author: typeof data.author === "string" ? data.author : DEFAULT_AUTHOR,
    explanation: typeof data.explanation === "string" ? data.explanation : "",
    cells,
    // Imported grids may not be symmetric; don't mirror edits unasked.
    symmetric: isSymmetric(cells),
  };

  // Attach clues to slots by their number in this grid's numbering.
  const { across, down } = numberGrid(cells);
  const clues: Record<string, string> = {};
  const attach = (slots: Slot[], list: unknown) => {
    if (!Array.isArray(list)) {
      return;
    }
    for (const entry of list) {
      const [number, text] = Array.isArray(entry)
        ? entry
        : [entry?.number, entry?.clue];
      const slot = slots.find((s) => s.number === Number(number));
      if (slot && typeof text === "string") {
        clues[slot.key] = text;
      }
    }
  };
  attach(across, data.clues?.Across);
  attach(down, data.clues?.Down);
  return { ...draft, clues };
}

export function isSymmetric(cells: Cell[][]): boolean {
  const height = cells.length;
  const width = cells[0].length;
  return cells.every((row, r) =>
    row.every(
      (cell, c) => cell.block === cells[height - 1 - r][width - 1 - c].block,
    ),
  );
}

export type Issue = {
  level: "error" | "warning";
  message: string;
  slotKey?: string;
};

// What stops a draft being ready to publish (errors), and what's worth a
// second look (warnings).
export function checkDraft(draft: Draft): Issue[] {
  const issues: Issue[] = [];
  const { across, down } = numberGrid(draft.cells);
  const slots = [...across, ...down];
  const label = (slot: Slot) =>
    `${slot.number}${slot.direction === "across" ? "A" : "D"}`;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.title)) {
    issues.push({ level: "error", message: "Choose a publish date." });
  }
  if (slots.length === 0) {
    issues.push({ level: "error", message: "The grid has no answers." });
  }
  const empty = draft.cells.flat().filter((c) => !c.block && !c.letter).length;
  if (empty > 0) {
    issues.push({
      level: "error",
      message: `${empty} square${empty === 1 ? " is" : "s are"} still empty.`,
    });
  }
  for (const slot of slots) {
    if (!(draft.clues[slot.key] ?? "").trim()) {
      issues.push({
        level: "error",
        message: `${label(slot)} needs a clue.`,
        slotKey: slot.key,
      });
    }
  }

  // Squares that belong to no answer at all, or to only one.
  const counts = draft.cells.map((row) => row.map(() => 0));
  for (const slot of slots) {
    for (const [r, c] of slot.cells) {
      counts[r][c]++;
    }
  }
  let orphans = 0;
  let unchecked = 0;
  draft.cells.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (cell.block) return;
      if (counts[r][c] === 0) orphans++;
      else if (counts[r][c] === 1) unchecked++;
    }),
  );
  if (orphans > 0) {
    issues.push({
      level: "error",
      message: `${orphans} square${orphans === 1 ? " isn't" : "s aren't"} part of any answer.`,
    });
  }
  if (unchecked > 0) {
    issues.push({
      level: "warning",
      message: `${unchecked} square${unchecked === 1 ? " is" : "s are"} only in one answer.`,
    });
  }

  for (const slot of slots) {
    if (slot.length === 2) {
      issues.push({
        level: "warning",
        message: `${label(slot)} is only two letters.`,
        slotKey: slot.key,
      });
    }
  }

  const seen = new Map<string, Slot>();
  for (const slot of slots) {
    const answer = slotAnswer(draft.cells, slot);
    if (answer.length !== slot.length) continue;
    const first = seen.get(answer);
    if (first) {
      issues.push({
        level: "warning",
        message: `${answer} appears twice (${label(first)} and ${label(slot)}).`,
        slotKey: slot.key,
      });
    } else {
      seen.set(answer, slot);
    }
  }
  return issues;
}

// A puzzle as the builder would save it, for comparing with a draft. Older
// puzzles carry extra fields (and non-date titles) that saving drops.
export const normalizeIpuz = (ipuz: IpuzData, date: string): IpuzData =>
  toIpuz({ ...fromIpuz(ipuz), title: date });

export type ChangeSummary = {
  changes: string[];
  // Changes that can upset players' saved progress on a published puzzle.
  affectsProgress: boolean;
};

const list = (items: string[], max = 6) =>
  items.length <= max
    ? items.join(", ")
    : `${items.slice(0, max).join(", ")} and ${items.length - max} more`;

// What saving `after` over `before` changes, in words.
export function describeChanges(
  before: IpuzData,
  after: IpuzData,
): ChangeSummary {
  const changes: string[] = [];
  const { width: w0, height: h0 } = before.dimensions;
  const { width: w1, height: h1 } = after.dimensions;
  if (w0 !== w1 || h0 !== h1) {
    return {
      changes: [`The grid changes size, from ${w0}×${h0} to ${w1}×${h1}.`],
      affectsProgress: true,
    };
  }

  let affectsProgress = false;
  const isBlock = (ipuz: IpuzData, r: number, c: number) =>
    ipuz.solution[r][c] === "#";
  let blocks = 0;
  for (let r = 0; r < h1; r++) {
    for (let c = 0; c < w1; c++) {
      if (isBlock(before, r, c) !== isBlock(after, r, c)) blocks++;
    }
  }
  if (blocks > 0) {
    changes.push(
      `${blocks} square${blocks === 1 ? " changes" : "s change"} between black and white, which renumbers the grid.`,
    );
    affectsProgress = true;
  } else {
    // Same shape: compare answers and clues slot by slot.
    const { across, down } = numberGrid(fromIpuz(after).cells);
    const answers: string[] = [];
    for (const slot of [...across, ...down]) {
      const was = slot.cells.map(([r, c]) => before.solution[r][c]).join("");
      const now = slot.cells.map(([r, c]) => after.solution[r][c]).join("");
      if (was !== now) {
        answers.push(
          `${slot.number}${slot.direction === "across" ? "A" : "D"} ${was} → ${now}`,
        );
      }
    }
    if (answers.length > 0) {
      changes.push(`Answers change: ${list(answers, 4)}.`);
      affectsProgress = true;
    }

    const clues: string[] = [];
    for (const [direction, label] of [
      ["Across", "A"],
      ["Down", "D"],
    ] as const) {
      const old = new Map(before.clues[direction]);
      for (const [n, text] of after.clues[direction]) {
        if ((old.get(n) ?? "") !== text) clues.push(`${n}${label}`);
      }
    }
    if (clues.length > 0) {
      changes.push(
        `${clues.length} clue${clues.length === 1 ? "" : "s"} edited: ${list(clues)}.`,
      );
    }

    const circled = (ipuz: IpuzData, r: number, c: number) => {
      const cell = ipuz.puzzle[r][c];
      return typeof cell === "object" && cell?.style?.shapebg === "circle";
    };
    let circles = 0;
    for (let r = 0; r < h1; r++) {
      for (let c = 0; c < w1; c++) {
        if (circled(before, r, c) !== circled(after, r, c)) circles++;
      }
    }
    if (circles > 0) {
      changes.push(
        `${circles} circled square${circles === 1 ? "" : "s"} added or removed.`,
      );
    }
  }
  if (before.author !== after.author) {
    changes.push(`The author changes to ${after.author || "nobody"}.`);
  }
  if (before.explanation !== after.explanation) {
    const change = !before.explanation
      ? "added"
      : !after.explanation
        ? "removed"
        : "edited";
    changes.push(`The "Did you know?" line is ${change}.`);
  }
  if (changes.length === 0) {
    changes.push("Nothing has changed.");
  }
  return { changes, affectsProgress };
}
