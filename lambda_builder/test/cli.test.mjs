import { test } from "node:test";
import assert from "node:assert/strict";
import { describeChanges, parseChangesFile } from "../cli.mjs";
import { parseWordList } from "../wordlist.mjs";

test("reads a changes file with reasons", () => {
  const { changes, reasons, problems } = parseChangesFile(
    "# from the LAKSA grid\nmakan;55   # common Singlish\n\nICAME;30 # partial\nSAEED ; remove\n",
  );
  assert.deepEqual(problems, []);
  assert.deepEqual(changes, [
    { word: "MAKAN", score: 55 },
    { word: "ICAME", score: 30 },
    { word: "SAEED", remove: true },
  ]);
  assert.equal(reasons.get("MAKAN"), "common Singlish");
  assert.equal(reasons.get("SAEED"), "");
});

test("reports bad lines and repeats", () => {
  const { problems } = parseChangesFile(
    "MAKAN\nLAH;55\nLAH;50\nKIASU;101\nHDB;4.5\nTWO WORDS;50\n",
  );
  assert.deepEqual(problems, [
    "Line 1: expected WORD;score or WORD;remove.",
    "Line 3: LAH is listed twice.",
    "Line 6: expected WORD;score or WORD;remove.",
    "KIASU: scores are whole numbers from 0 to 100.",
    "HDB: scores are whole numbers from 0 to 100.",
  ]);
});

test("describes changes against the current list", () => {
  const entries = parseWordList("ICAME;55\nSAEED;50\nLAKSA;55\n");
  const { changes, reasons } = parseChangesFile(
    "MAKAN;55 # Singlish\nICAME;30\nSAEED;remove\nLAKSA;55\nNOPE;remove\n",
  );
  assert.deepEqual(describeChanges(entries, changes, reasons), [
    "MAKAN            new -> 55  Singlish",
    "ICAME             55 -> 30",
    "SAEED             50 -> removed",
    "LAKSA             55 -> 55  (no change)",
    "NOPE             new -> removed  (no change)",
  ]);
});
