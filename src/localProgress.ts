// Progress kept in the browser for every player, keyed by puzzle date.

export type Grid = string[][];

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

export function loadLocal(
  date: string,
  height: number,
  width: number,
): Grid | null {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(date)) ?? "null");
    return isGrid(saved?.inputGrid, height, width) ? saved.inputGrid : null;
  } catch {
    return null;
  }
}

export function saveLocal(date: string, inputGrid: Grid): void {
  try {
    localStorage.setItem(
      storageKey(date),
      JSON.stringify({ inputGrid, updatedAt: Date.now() }),
    );
  } catch {
    // Storage full or disabled: the server copy still works when logged in.
  }
}

export const filledCount = (grid: Grid): number =>
  grid.reduce(
    (count, row) => count + row.filter((cell) => cell !== "").length,
    0,
  );
