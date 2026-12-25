// A command-line front end to the builder's fill solver, for building grids
// in a terminal (or with Claude Code) instead of in the builder.
//
//   node scripts/grid.ts check  <grid>
//   node scripts/grid.ts count  <pattern> [--show N]
//   node scripts/grid.ts list   <grid> [--show N]
//   node scripts/grid.ts fill   <grid> [--tries N] [--avoid WORD,WORD]
//   node scripts/grid.ts save   <grid> <file.json> [--author NAME] [--title T]
//
// A grid is its rows separated by "/": letters, "." for an empty square and
// "#" for a block, e.g. "#..../...../...../...../....#". A pattern is one
// answer the same way, e.g. "S.A.S".
//
// Options for every command:
//   --clean       only words scored 50 or more (default: 40 or more)
//   --words FILE  the word list (default: $XWORDSG_WORDS, or
//                 ~/wordlists/xwordsg.dict)
//   --past FILE   past answers, as saved by cli.mjs pull (default:
//                 $XWORDSG_PAST, or ~/wordlists/past-clues.json if it exists;
//                 "none" to skip). They are ranked lower, as in the
//                 builder, if used in the last 90 days: 15 within 30 days,
//                 10 after that, plus 2 for each extra use, up to 20. Shown
//                 as e.g. "-12".
//
// A word list is one "WORD;score" per line, scores 0 to 100 (50 good, 40s
// usable). Spread the Wordlist works as is:
// https://www.spreadthewordlist.com (CC BY-NC-SA 4.0).
//
// save writes an ipuz file, which the builder (and most crossword apps)
// can open. Its author is blank unless you give --author.
//
// The Xword SG list itself is private: see lambda_builder/cli.mjs to pull it
// (and the past puzzles) from S3 or push changes to it.

import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { parseArgs } from "node:util";
import { autofill, listFills, type FillSlot } from "../src/builder/autofill.ts";
import {
  checkDraft,
  isSymmetric,
  newDraft,
  numberGrid,
  toIpuz,
  type Cell,
  type Slot,
} from "../src/builder/model.ts";
import {
  type PastUse,
  repeatPenalties,
  WordIndex,
} from "../src/builder/words.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    clean: { type: "boolean", default: false },
    words: { type: "string" },
    past: { type: "string" },
    show: { type: "string", default: "20" },
    tries: { type: "string", default: "5" },
    avoid: { type: "string", default: "" },
    author: { type: "string", default: "" },
    title: { type: "string", default: "" },
    help: { type: "boolean", short: "h", default: false },
  },
});

function usage(): never {
  const text = readFileSync(new URL(import.meta.url), "utf8");
  const header = text.slice(0, text.indexOf("\nimport"));
  console.log(header.replace(/^\/\/ ?/gm, ""));
  process.exit(1);
}

const [command, ...args] = positionals;
if (values.help || !command) usage();

const minScore = values.clean ? 50 : 40;
const show = Number(values.show);
const DEFAULT_WORDS = `${homedir()}/wordlists/xwordsg.dict`;
const wordsPath = values.words ?? process.env.XWORDSG_WORDS ?? DEFAULT_WORDS;
if (!existsSync(wordsPath)) {
  console.error(
    `No word list at ${wordsPath}. Pass one with --words FILE: one ` +
      `"WORD;score" per line, such as Spread the Wordlist's ` +
      `spreadthewordlist_caps.dict from https://www.spreadthewordlist.com.`,
  );
  process.exit(1);
}
const index = WordIndex.fromText(readFileSync(wordsPath, "utf8"), minScore);

// Past answers, for the repeat penalty.
const DEFAULT_PAST = `${homedir()}/wordlists/past-clues.json`;
const pastPath = values.past ?? process.env.XWORDSG_PAST ?? DEFAULT_PAST;
if (pastPath !== "none" && existsSync(pastPath)) {
  const { puzzles } = JSON.parse(readFileSync(pastPath, "utf8")) as {
    puzzles: { date: string; entries: [string, string][] }[];
  };
  const past: Record<string, PastUse[]> = {};
  for (const { date, entries } of puzzles) {
    for (const [answer] of new Map(entries)) {
      (past[answer] ??= []).push({ date });
    }
  }
  index.setPenalties(
    repeatPenalties(past, new Date().toISOString().slice(0, 10)),
  );
} else if (values.past && pastPath !== "none") {
  console.error(`No past answers at ${pastPath}.`);
  process.exit(1);
}

// The Xword SG list is saved in the builder, to S3, not to this copy.
const ageDays = (Date.now() - statSync(wordsPath).mtimeMs) / 86_400_000;
if (wordsPath === DEFAULT_WORDS && ageDays > 1) {
  console.error(
    `(The local word list is ${Math.floor(ageDays)} days old: ` +
      "node lambda_builder/cli.mjs pull gets the current one.)",
  );
}

function parseGrid(text: string | undefined): Cell[][] {
  if (!text) usage();
  const rows = text.toUpperCase().split("/").filter(Boolean);
  const width = rows[0].length;
  if (rows.some((row) => row.length !== width)) {
    throw new Error("Every row of the grid needs the same length.");
  }
  return rows.map((row) =>
    [...row].map((ch) => {
      if (!/^[A-Z.#]$/.test(ch)) {
        throw new Error(`"${ch}" isn't a letter, "." or "#".`);
      }
      return {
        block: ch === "#",
        letter: /[A-Z]/.test(ch) ? ch : "",
        circle: false,
      };
    }),
  );
}

const letterGrid = (cells: Cell[][]) =>
  cells.map((row) => row.map((c) => (c.block ? "#" : c.letter)));

const showGrid = (letters: string[][]) =>
  letters.map((row) => "  " + row.map((ch) => ch || ".").join(" ")).join("\n");

const oneLine = (letters: string[][]) =>
  letters.map((row) => row.map((ch) => ch || ".").join("")).join("/");

const label = (slot: Slot) =>
  `${slot.number}${slot.direction === "across" ? "A" : "D"}`;

const answer = (letters: string[][], slot: Slot) =>
  slot.cells.map(([r, c]) => letters[r][c] || ".").join("");

function slotsOf(cells: Cell[][]) {
  const { across, down } = numberGrid(cells);
  return [...across, ...down];
}

// The answers of a filled grid with their scores, and their average.
function describeFill(letters: string[][], slots: Slot[]) {
  const scores = slots.map((slot) => index.score(answer(letters, slot)) ?? 0);
  const average = scores.reduce((a, b) => a + b, 0) / scores.length;
  const repeats = slots.filter(
    (slot) => index.penalty(answer(letters, slot)) > 0,
  ).length;
  const words = slots
    .map((slot, i) => {
      const text = answer(letters, slot);
      const penalty = index.penalty(text);
      return `${label(slot)} ${text} ${scores[i]}${penalty ? `-${penalty}` : ""}`;
    })
    .join(", ");
  return { average, repeats, words };
}

function check(cells: Cell[][]) {
  const letters = letterGrid(cells);
  const slots = slotsOf(cells);
  console.log(showGrid(letters));
  console.log(
    `${cells[0].length}×${cells.length}, ${slots.length} answers, ` +
      `${isSymmetric(cells) ? "symmetric" : "NOT symmetric"}`,
  );
  const draft = { ...newDraft(cells[0].length, cells.length), cells };
  for (const issue of checkDraft(draft)) {
    // A grid being built has no date or clues yet.
    if (/publish date|needs a clue|still empty/.test(issue.message)) continue;
    console.log(`${issue.level}: ${issue.message}`);
  }
  for (const slot of slots) {
    const pattern = slot.cells.map(([r, c]) => letters[r][c]);
    const text = answer(letters, slot);
    if (pattern.every(Boolean)) {
      const score = index.score(text);
      const penalty = index.penalty(text);
      console.log(
        `${label(slot)} ${text}: ${score === undefined ? "NOT IN LIST" : `score ${score}`}` +
          (penalty ? `, used recently (-${penalty})` : "") +
          (score !== undefined && score < minScore ? " (below minimum)" : ""),
      );
    } else {
      const n = index.count(pattern);
      const sample = best(pattern).slice(0, 5).join(" ");
      console.log(
        `${label(slot)} ${text}: ${n} match${n === 1 ? "" : "es"}${n ? ` (${sample}${n > 5 ? " …" : ""})` : " — DEAD END"}`,
      );
    }
  }
}

// Every match for a pattern, best first (score less any repeat penalty).
const best = (pattern: string[]) =>
  index.matches(pattern).sort((a, b) => index.rank(b) - index.rank(a));

const scoreText = (word: string) =>
  `${index.score(word)}${index.penalty(word) ? `-${index.penalty(word)}` : ""}`;

function count(text: string | undefined) {
  if (!text) usage();
  const words = best(
    [...text.toUpperCase()].map((ch) => (ch === "." || ch === "?" ? "" : ch)),
  );
  console.log(`${words.length} matches at ${minScore}+`);
  console.log(
    words
      .slice(0, show)
      .map((w) => `${w} ${scoreText(w)}`)
      .join(", "),
  );
}

function list(cells: Cell[][]) {
  const slots = slotsOf(cells);
  const result = listFills(index, letterGrid(cells), slots as FillSlot[], {
    timeLimitMs: 5000,
  });
  if (!result.complete) {
    console.log("Too many fills to list. Use fill to sample some.");
    return;
  }
  console.log(
    result.fills.length === 0
      ? "No fill exists."
      : `${result.fills.length} fill${result.fills.length === 1 ? "" : "s"}, best first:`,
  );
  result.fills.slice(0, show).forEach((letters, i) => {
    const { average, repeats, words } = describeFill(letters, slots);
    console.log(
      `\n#${i + 1} ${oneLine(letters)}  average ${average.toFixed(1)}, ${repeats} recent repeat${repeats === 1 ? "" : "s"}`,
    );
    console.log(`  ${words}`);
  });
}

function fill(cells: Cell[][]) {
  const slots = slotsOf(cells);
  const avoid = new Set(
    values.avoid
      .toUpperCase()
      .split(",")
      .map((w) => w.trim())
      .filter(Boolean),
  );
  const seen = new Set<string>();
  for (let i = 0; i < Number(values.tries); i++) {
    const result = autofill(index, letterGrid(cells), slots as FillSlot[], {
      avoid,
      timeLimitMs: 10_000,
    });
    if (!result.ok) {
      console.log(result.reason);
      return;
    }
    const key = oneLine(result.letters);
    if (seen.has(key)) continue;
    seen.add(key);
    const { average, repeats, words } = describeFill(result.letters, slots);
    console.log(
      `\n${key}  average ${average.toFixed(1)}, ${repeats} recent repeat${repeats === 1 ? "" : "s"}`,
    );
    console.log(`  ${words}`);
    // Steer the next try away from this fill's new words.
    for (const slot of slots) avoid.add(answer(result.letters, slot));
  }
}

function save(cells: Cell[][], file: string | undefined) {
  if (!file) usage();
  const draft = {
    ...newDraft(cells[0].length, cells.length),
    cells,
    author: values.author,
    title: values.title,
    symmetric: isSymmetric(cells),
  };
  writeFileSync(file, JSON.stringify(toIpuz(draft), null, 2) + "\n");
  console.log(`Saved ${file}. Open it in the builder to write the clues.`);
}

try {
  switch (command) {
    case "check":
      check(parseGrid(args[0]));
      break;
    case "count":
      count(args[0]);
      break;
    case "list":
      list(parseGrid(args[0]));
      break;
    case "fill":
      fill(parseGrid(args[0]));
      break;
    case "save":
      save(parseGrid(args[0]), args[1]);
      break;
    default:
      usage();
  }
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
