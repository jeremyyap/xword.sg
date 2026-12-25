// Progress kept in the browser for every player, keyed by puzzle date.

export type Grid = string[][];
// seconds is null when the solve wasn't timed from the start.
export type Progress = { inputGrid: Grid; seconds: number | null };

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
export function savedSeconds(grid: Grid, seconds: unknown): number | null {
  if (typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0) {
    return seconds;
  }
  return filledCount(grid) === 0 ? 0 : null;
}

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
          seconds: savedSeconds(saved.inputGrid, saved.seconds),
        }
      : null;
  } catch {
    return null;
  }
}

export function saveLocal(
  date: string,
  { inputGrid, seconds }: Progress,
): void {
  try {
    localStorage.setItem(
      storageKey(date),
      JSON.stringify({ inputGrid, seconds, updatedAt: Date.now() }),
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
