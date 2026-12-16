// Every clue used so far, by answer, so the builder can show past clues.
import { expectedNumbering } from "./validate.mjs";

// A puzzle's answers and clues: [{ answer, clue, direction, number }].
// Tolerates older puzzles' variations, like the builder's own import.
export function cluesOf(puzzle) {
  const grid = puzzle?.puzzle;
  const solution = puzzle?.solution;
  if (!Array.isArray(grid) || !Array.isArray(solution)) return [];
  const block = puzzle.block ?? "#";
  const letters = grid.map((row, r) =>
    (Array.isArray(row) ? row : []).map((cell, c) => {
      const answer = solution[r]?.[c];
      if (cell === block || answer === block || cell === null) return "#";
      const value = typeof answer === "object" ? answer?.value : answer;
      return typeof value === "string" ? value.toUpperCase().slice(0, 1) : "";
    }),
  );
  if (letters.length === 0 || letters[0].length === 0) return [];
  const { numbers } = expectedNumbering(letters);
  const start = new Map();
  numbers.forEach((row, r) => row.forEach((n, c) => n && start.set(n, [r, c])));
  const read = (r, c, dr, dc) => {
    let word = "";
    while (letters[r]?.[c] !== undefined && letters[r][c] !== "#") {
      word += letters[r][c] || "?";
      r += dr;
      c += dc;
    }
    return word;
  };

  const found = [];
  for (const [direction, dr, dc] of [
    ["Across", 0, 1],
    ["Down", 1, 0],
  ]) {
    const list = puzzle.clues?.[direction];
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const [number, clue] = Array.isArray(entry)
        ? entry
        : [entry?.number, entry?.clue];
      const at = start.get(Number(number));
      if (!at || typeof clue !== "string" || !clue.trim()) continue;
      const answer = read(at[0], at[1], dr, dc);
      if (/^[A-Z]{2,}$/.test(answer)) {
        found.push({
          answer,
          clue: clue.trim(),
          direction,
          number: Number(number),
        });
      }
    }
  }
  return found;
}
