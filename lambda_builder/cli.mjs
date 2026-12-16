// The word list from your own machine, with your AWS credentials:
//
//   node lambda_builder/cli.mjs pull
//   node lambda_builder/cli.mjs push CHANGES [--yes] [--max N]
//   node lambda_builder/cli.mjs versions
//
// pull saves the current list to ~/wordlists/xwordsg.dict (or $XWORDSG_WORDS),
// and the answers and clues of every published and queued puzzle to
// ~/wordlists/past-clues.json (or $XWORDSG_PAST), where scripts/grid.ts reads
// them: it ranks answers used before lower, as the builder does. The clues
// come from the clue index in S3, which pull brings up to date first, so
// only puzzles new or changed since are read.
//
// push applies a file of changes to the list in S3, one per line:
//
//   MAKAN;55      # common Singlish
//   ICAME;30      # partial phrase
//   SAEED;remove
//
// Without --yes it only shows what would change. It changes the stored list
// the same way the builder does: only the words named, and only if nobody
// saved in between (it re-reads and retries if they did). The bucket keeps
// the version it replaces, so the builder's Word list > Earlier versions can
// undo it. At most 50 changes at a time unless --max says otherwise, so each
// batch stays small enough to read.

import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { checkChanges, parseWordList, saveChanges } from "./wordlist.mjs";

export const DEFAULT_MAX = 50;

// Lines of "WORD;score" or "WORD;remove", each with an optional "# reason".
// Blank lines and lines starting with # are skipped.
export function parseChangesFile(text) {
  const changes = [];
  const reasons = new Map();
  const problems = [];
  text.split("\n").forEach((raw, i) => {
    const [body, ...rest] = raw.split("#");
    const line = body.trim();
    if (!line) return;
    const match = /^([A-Za-z]+)\s*;\s*(\S+)$/.exec(line);
    if (!match) {
      problems.push(`Line ${i + 1}: expected WORD;score or WORD;remove.`);
      return;
    }
    const word = match[1].toUpperCase();
    if (reasons.has(word)) {
      problems.push(`Line ${i + 1}: ${word} is listed twice.`);
      return;
    }
    const value = match[2].toLowerCase();
    const change =
      value === "remove"
        ? { word, remove: true }
        : { word, score: /^\d+$/.test(value) ? Number(value) : NaN };
    changes.push(change);
    reasons.set(word, rest.join("#").trim());
  });
  if (changes.length > 0) problems.push(...checkChanges(changes));
  return { changes, reasons, problems };
}

// One line per change, against the list as it is now, e.g.
// "MAKAN  new -> 55  common Singlish". Changes that change nothing are
// marked so.
export function describeChanges(entries, changes, reasons = new Map()) {
  return changes.map((change) => {
    const before = entries.get(change.word);
    const from = before === undefined ? "new" : String(before);
    const to = change.remove ? "removed" : String(change.score);
    const same =
      (change.remove && before === undefined) || before === change.score;
    const reason = reasons.get(change.word);
    return (
      `${change.word.padEnd(16)} ${from.padStart(3)} -> ${to}` +
      (same ? "  (no change)" : "") +
      (reason ? `  ${reason}` : "")
    );
  });
}

export const localPath = () =>
  process.env.XWORDSG_WORDS ?? `${homedir()}/wordlists/xwordsg.dict`;

export const pastPath = () =>
  process.env.XWORDSG_PAST ?? `${homedir()}/wordlists/past-clues.json`;

const when = (date) =>
  date.toLocaleString("en-SG", { timeZone: "Asia/Singapore" });

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      yes: { type: "boolean", default: false },
      max: { type: "string", default: String(DEFAULT_MAX) },
      bucket: {
        type: "string",
        default: process.env.XWORDSG_BUCKET ?? "queue.xword.jeremyy.dev",
      },
      site: {
        type: "string",
        default: process.env.XWORDSG_SITE_BUCKET ?? "xword.jeremyy.dev",
      },
    },
  });
  const [command, file] = positionals;
  if (!["pull", "push", "versions"].includes(command)) {
    const text = readFileSync(new URL(import.meta.url), "utf8");
    console.log(
      text.slice(0, text.indexOf("\nimport")).replace(/^\/\/ ?/gm, ""),
    );
    process.exit(1);
  }

  // Loaded here so the functions above can be tested without AWS.
  const { S3Client } = await import("@aws-sdk/client-s3");
  const { createS3WordList } = await import("./s3wordlist.mjs");
  const s3 = new S3Client({
    region: process.env.AWS_REGION ?? "ap-southeast-1",
  });
  const store = createS3WordList(s3, values.bucket);
  const { createS3Store } = await import("./s3store.mjs");
  const { createClueIndex } = await import("./clueindex.mjs");
  const puzzles = createS3Store(s3, {
    queue: values.bucket,
    site: values.site,
  });

  const pull = async () => {
    const current = await store.read();
    if (!current) throw new Error("There's no word list in S3.");
    writeFileSync(localPath(), current.text);
    console.log(
      `Saved ${parseWordList(current.text).size.toLocaleString()} words to ${localPath()}.`,
    );
  };

  if (command === "pull") {
    await pull();
    const past = (await createClueIndex(puzzles).pastClues()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    writeFileSync(
      pastPath(),
      JSON.stringify({
        pulledAt: new Date().toISOString(),
        puzzles: past.map(({ date, entries }) => ({ date, entries })),
      }) + "\n",
    );
    console.log(
      `Saved the answers and clues of ${past.length} puzzles to ${pastPath()}.`,
    );
    return;
  }

  if (command === "versions") {
    for (const v of await store.versions()) {
      console.log(
        `${when(v.savedAt)}  ${v.id}${v.current ? "  (current)" : ""}`,
      );
    }
    return;
  }

  if (!file) throw new Error("push needs a file of changes.");
  const { changes, reasons, problems } = parseChangesFile(
    readFileSync(file, "utf8"),
  );
  if (changes.length === 0) throw new Error(`No changes in ${file}.`);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  const max = Number(values.max);
  if (changes.length > max) {
    throw new Error(
      `${changes.length} changes is more than ${max} at once. Split the file, or pass --max.`,
    );
  }
  const current = await store.read();
  if (!current) throw new Error("There's no word list in S3.");
  console.log(
    describeChanges(parseWordList(current.text), changes, reasons).join("\n"),
  );
  if (!values.yes) {
    console.log(
      `\n${changes.length} changes. Nothing saved: add --yes to save.`,
    );
    return;
  }
  const count = await saveChanges(store, changes);
  console.log(`\nSaved. The list has ${count.toLocaleString()} words.`);
  await pull();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
