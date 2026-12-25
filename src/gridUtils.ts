import type { CheckScope } from "./CheckMenu";
import type { CellData, CellSelection, CrosswordData } from "./CrosswordData";

export function checkGrid(
  inputGrid: Array<Array<CellData>>,
  answerGrid: Array<Array<CellData>>,
): boolean {
  for (let row = 0; row < answerGrid.length; row++) {
    for (let col = 0; col < answerGrid[0].length; col++) {
      if (
        answerGrid[row][col] != "#" &&
        answerGrid[row][col] != inputGrid[row][col]
      ) {
        return false;
      }
    }
  }
  return true;
}

export function getInitialActiveState(
  grid: Array<Array<CellData>>,
): CellSelection {
  for (let row = 0; row < grid.length; row++) {
    for (let col = 0; col < grid[0].length; col++) {
      const cellInfo = grid[row][col];
      if (cellInfo !== "#") {
        return { row, col, horizontal: true };
      }
    }
  }
  return { row: -1, col: -1, horizontal: true };
}

export function getNextCell(
  puzzleGrid: Array<Array<CellData>>,
  current: CellSelection,
): CellSelection {
  const width = puzzleGrid[0].length;
  const height = puzzleGrid.length;
  let { row, col } = current;
  const { horizontal } = current;

  if (horizontal) {
    do {
      col = (col + 1) % width;
      if (col === 0) {
        row = (row + 1) % height;
      }
    } while (puzzleGrid[row][col] == "#");
  } else {
    do {
      row = (row + 1) % height;
      if (row === 0) {
        col = (col + 1) % width;
      }
    } while (puzzleGrid[row][col] == "#");
  }
  return { row, col, horizontal };
}

export function getPreviousCell(
  grid: Array<Array<CellData>>,
  current: CellSelection,
): CellSelection {
  const width = grid[0].length;
  const height = grid.length;
  let { row, col } = current;
  const { horizontal } = current;

  if (horizontal) {
    do {
      if (col === 0) {
        row = (row + height - 1) % height;
      }
      col = (col + width - 1) % width;
    } while (grid[row][col] == "#");
  } else {
    do {
      if (row === 0) {
        col = (col + width - 1) % width;
      }
      row = (row + height - 1) % height;
    } while (grid[row][col] == "#");
  }
  return { row, col, horizontal };
}

export function getClueStart(
  puzzleGrid: Array<Array<CellData>>,
  clueNumber: number,
  horizontal: boolean,
): CellSelection {
  for (let row = 0; row < puzzleGrid.length; row++) {
    for (let col = 0; col < puzzleGrid[0].length; col++) {
      const cellInfo = puzzleGrid[row][col];
      if (
        cellInfo === clueNumber ||
        (cellInfo instanceof Object && cellInfo.cell === clueNumber)
      ) {
        return { row, col, horizontal };
      }
    }
  }
  return { row: -1, col: -1, horizontal };
}

// Whether a check or reveal has shown the letter in a cell to be right.
export const isConfirmed = (
  input: string,
  checked: string,
  solution: string,
): boolean => input !== "" && input === checked && input === solution;

// The cells that a check or reveal covers: the selected letter, the selected
// clue's answer or the whole puzzle.
export function getScopeCells(
  { puzzle, mappedAcrossClues, mappedDownClues }: CrosswordData,
  { row, col, horizontal }: CellSelection,
  scope: CheckScope,
): Array<{ row: number; col: number }> {
  const mappedClues = horizontal ? mappedAcrossClues : mappedDownClues;
  const activeClue = mappedClues[row][col];
  if (scope === "letter" || (scope === "word" && activeClue === null)) {
    return [{ row, col }];
  }
  return puzzle
    .flatMap((cells, row) => cells.map((cell, col) => ({ cell, row, col })))
    .filter(
      ({ cell, row, col }) =>
        cell !== "#" &&
        (scope === "puzzle" || mappedClues[row][col] === activeClue),
    );
}

// The clue number printed in a cell, if any.
export function getClueNumber(cellInfo: CellData): number | null {
  if (cellInfo instanceof Object) {
    return cellInfo.cell === 0 ? null : cellInfo.cell;
  }

  if (typeof cellInfo === "string") {
    return null;
  }

  return cellInfo === 0 ? null : cellInfo;
}
