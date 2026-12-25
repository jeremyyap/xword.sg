import type { CellSelection, CrosswordData } from "./CrosswordData";

export type ClueReferences = { across: Set<number>; down: Set<number> };

// "6-Across", "6 Across" or "4- and 6-Across". Lowercase needs the hyphen,
// so that "3 down, 2 to go" isn't a reference.
const REFERENCE =
  /\b((?:\d+-(?:\s*(?:,|\/|&|and|or))+\s*)*\d+)(?:-([Aa]cross|[Dd]own)|\s(Across|Down))\b/g;

// The answers that the selected clue mentions, leaving out itself and any
// that aren't in the grid.
export function getReferencedClues(
  data: CrosswordData,
  { row, col, horizontal }: CellSelection,
): ClueReferences {
  const references = { across: new Set<number>(), down: new Set<number>() };
  const active = (horizontal ? data.mappedAcrossClues : data.mappedDownClues)[
    row
  ]?.[col];
  if (active == null) {
    return references;
  }

  const clue = (horizontal ? data.acrossClues : data.downClues)[active] ?? "";
  for (const [, numbers, hyphenated, spaced] of clue.matchAll(REFERENCE)) {
    const isAcross = (hyphenated ?? spaced).toLowerCase() === "across";
    const clues = isAcross ? data.acrossClues : data.downClues;
    for (const n of numbers.match(/\d+/g)!.map(Number)) {
      if (n in clues && !(isAcross === horizontal && n === active)) {
        references[isAcross ? "across" : "down"].add(n);
      }
    }
  }
  return references;
}
