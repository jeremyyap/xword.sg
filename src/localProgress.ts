// Progress kept in the browser for every player, keyed by puzzle date.

export type Grid = string[][];
export type Progress = {
  inputGrid: Grid;
  // Null in saves from before solves were timed.
  seconds: number | null;
  // The letters the player had revealed, and "" elsewhere.
  revealedGrid: Grid;
  // The player has used check, auto-check or reveal.
  usedHints: boolean;
};

const storageKey = (date: string) => `xword:progress:${date}`;

export function isGrid(
  value: unknown,
  height: number,
  width: number,
): value is Grid {
  return (
    Array.isArray(value) &&
    value.length === height &&
    value.every(
      (row) =>
        Array.isArray(row) &&
        row.length === width &&
        row.every((cell) => typeof cell === "string"),
    )
  );
}

// The solve time of a save, from the browser or the server.
export const savedSeconds = (seconds: unknown): number | null =>
  typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0
    ? seconds
    : null;

export const emptyGrid = (height: number, width: number): Grid =>
  Array.from({ length: height }, () => new Array(width).fill(""));

// The revealed letters of a save, from the browser or the server. Saves from
// before letters could be revealed have none.
export const savedReveals = (
  revealedGrid: unknown,
  height: number,
  width: number,
): Grid =>
  isGrid(revealedGrid, height, width) ? revealedGrid : emptyGrid(height, width);

// Saves from before this was tracked count as hinted: there's no telling.
export const savedHints = (usedHints: unknown): boolean => usedHints !== false;

export function loadLocal(
  date: string,
  height: number,
  width: number,
): Progress | null {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(date)) ?? "null");
    return isGrid(saved?.inputGrid, height, width)
      ? {
          inputGrid: saved.inputGrid,
          seconds: savedSeconds(saved.seconds),
          revealedGrid: savedReveals(saved.revealedGrid, height, width),
          usedHints: savedHints(saved.usedHints),
        }
      : null;
  } catch {
    return null;
  }
}

export function saveLocal(date: string, progress: Progress): void {
  try {
    localStorage.setItem(
      storageKey(date),
      JSON.stringify({ ...progress, updatedAt: Date.now() }),
    );
  } catch {
    // Storage full or disabled: the server copy still works when logged in.
  }
}

// Update the time without a change to the grid. If the saved grid isn't this
// one, another tab has moved on, and its progress is left alone.
export function saveLocalTime(date: string, progress: Progress): void {
  const { inputGrid } = progress;
  const saved = loadLocal(date, inputGrid.length, inputGrid[0].length);
  const isSameGrid =
    saved === null
      ? filledCount(inputGrid) === 0
      : JSON.stringify(saved.inputGrid) === JSON.stringify(inputGrid);
  if (isSameGrid) {
    saveLocal(date, progress);
  }
}

export const filledCount = (grid: Grid): number =>
  grid.reduce(
    (count, row) => count + row.filter((cell) => cell !== "").length,
    0,
  );
