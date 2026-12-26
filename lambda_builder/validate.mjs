// Checks a puzzle (ipuz, as the builder exports it) before it's saved: the
// same rules as the builder's own checks, so nothing broken reaches players.

export const MIN_SIZE = 3;
export const MAX_SIZE = 15;
const MAX_CLUE_LENGTH = 300;
const MAX_EXPLANATION_LENGTH = 300;

const cellNumber = (cell) =>
  typeof cell === "number"
    ? cell
    : typeof cell === "object" && cell !== null
      ? cell.cell
      : NaN;

// The standard numbering for the blocks in `solution` ("#" = block).
export function expectedNumbering(solution) {
  const height = solution.length;
  const width = solution[0].length;
  const open = (r, c) =>
    r >= 0 && r < height && c >= 0 && c < width && solution[r][c] !== "#";
  const numbers = solution.map((row) => row.map(() => 0));
  const across = [];
  const down = [];
  let next = 1;
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      if (!open(r, c)) continue;
      const a = !open(r, c - 1) && open(r, c + 1);
      const d = !open(r - 1, c) && open(r + 1, c);
      if (!a && !d) continue;
      numbers[r][c] = next;
      if (a) across.push(next);
      if (d) down.push(next);
      next++;
    }
  }
  return { numbers, across, down };
}

// Returns a list of problems; empty when the puzzle can be published.
export function validatePuzzle(puzzle, date) {
  const errors = [];
  if (typeof puzzle !== "object" || puzzle === null) {
    return ["The puzzle isn't a JSON object."];
  }
  const { dimensions, solution, clues } = puzzle;
  const grid = puzzle.puzzle;
  const width = dimensions?.width;
  const height = dimensions?.height;
  const sizeOk = (n) => Number.isInteger(n) && n >= MIN_SIZE && n <= MAX_SIZE;
  if (!sizeOk(width) || !sizeOk(height)) {
    return [`The grid must be ${MIN_SIZE} to ${MAX_SIZE} squares each way.`];
  }
  const shapeOk = (g) =>
    Array.isArray(g) &&
    g.length === height &&
    g.every((row) => Array.isArray(row) && row.length === width);
  if (!shapeOk(grid) || !shapeOk(solution)) {
    return ["The grid doesn't match its dimensions."];
  }
  if (puzzle.title !== date) {
    errors.push(`The title should be the date, ${date}.`);
  }

  const { explanation } = puzzle;
  if (explanation !== undefined) {
    if (typeof explanation !== "string") {
      errors.push('The "Did you know?" line isn\'t text.');
    } else if (explanation.length > MAX_EXPLANATION_LENGTH) {
      errors.push('The "Did you know?" line is too long.');
    }
  }

  let empty = 0;
  let mismatched = 0;
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const answer = solution[r][c];
      const isBlock = answer === "#";
      if (isBlock !== (grid[r][c] === "#")) mismatched++;
      else if (!isBlock && !/^[A-Z]$/.test(answer)) empty++;
    }
  }
  if (mismatched > 0) {
    errors.push("The grid's black squares don't match the solution's.");
    return errors;
  }
  if (empty > 0) {
    errors.push(`${empty} square${empty === 1 ? " is" : "s are"} empty.`);
  }

  const expected = expectedNumbering(solution);
  let misnumbered = 0;
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      if (solution[r][c] === "#") continue;
      if (cellNumber(grid[r][c]) !== expected.numbers[r][c]) misnumbered++;
    }
  }
  if (misnumbered > 0) {
    errors.push("The grid's clue numbers are wrong.");
  }

  for (const [direction, numbers] of [
    ["Across", expected.across],
    ["Down", expected.down],
  ]) {
    const list = clues?.[direction];
    if (!Array.isArray(list)) {
      errors.push(`The ${direction} clues are missing.`);
      continue;
    }
    const given = list.map((entry) => (Array.isArray(entry) ? entry : []));
    if (
      given.length !== numbers.length ||
      given.some(([n], i) => n !== numbers[i])
    ) {
      errors.push(`The ${direction} clues don't match the grid's numbering.`);
      continue;
    }
    for (const [n, text] of given) {
      if (typeof text !== "string" || !text.trim()) {
        errors.push(`${n} ${direction} needs a clue.`);
      } else if (text.length > MAX_CLUE_LENGTH) {
        errors.push(`${n} ${direction}'s clue is too long.`);
      }
    }
  }
  return errors;
}
