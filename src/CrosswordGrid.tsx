import { useCallback } from "react";
import CrosswordCell from "./CrosswordCell";
import type { CellSelection, CrosswordData } from "./CrosswordData";
import type { ClueReferences } from "./clueReferences";
import { getClueStart } from "./gridUtils";

type Props = {
  data: CrosswordData;
  inputGrid: Array<Array<string>>;
  selection: CellSelection;
  setSelection: (selection: CellSelection) => void;
  references: ClueReferences;
  isAutoCheckEnabled: boolean;
  // The letters covered by past checks. Wrong ones are marked until changed.
  checkedGrid: Array<Array<string>>;
  // The letters the player had revealed, marked while they're in place.
  revealedGrid: Array<Array<string>>;
};

export default function CrosswordGrid({
  data,
  inputGrid,
  selection,
  setSelection,
  references,
  isAutoCheckEnabled,
  checkedGrid,
  revealedGrid,
}: Props) {
  const {
    dimensions: { height, width },
    puzzle: puzzleGrid,
    solution: solutionGrid,
    acrossClues,
    acrossClueNumbers,
    downClues,
    downClueNumbers,
    mappedAcrossClues,
    mappedDownClues,
  } = data;
  const { row: activeRow, col: activeCol, horizontal } = selection;
  const activeClue = horizontal
    ? mappedAcrossClues[activeRow][activeCol]
    : mappedDownClues[activeRow][activeCol];

  const handleClick = ({ row, col }: { row: number; col: number }) => {
    const { row: oldRow, col: oldCol, horizontal: oldHorizontal } = selection;
    const horizontal =
      row === oldRow && col === oldCol ? !oldHorizontal : oldHorizontal;
    setSelection({ row, col, horizontal });
  };

  const clues = horizontal ? acrossClues : downClues;
  const clueText = activeClue === null ? "" : clues[activeClue];

  const goToPreviousClue = useCallback(() => {
    const clueNumbers = horizontal ? acrossClueNumbers : downClueNumbers;
    const otherClueNumbers = horizontal ? downClueNumbers : acrossClueNumbers;
    const previousClueNumber = clueNumbers.findLast(
      (clue) => clue < activeClue!,
    );
    if (previousClueNumber != null) {
      setSelection(getClueStart(puzzleGrid, previousClueNumber, horizontal));
    } else {
      setSelection(
        getClueStart(puzzleGrid, otherClueNumbers.slice(-1)[0], !horizontal),
      );
    }
  }, [
    horizontal,
    acrossClueNumbers,
    downClueNumbers,
    activeClue,
    setSelection,
    puzzleGrid,
  ]);

  const goToNextClue = useCallback(() => {
    const clueNumbers = horizontal ? acrossClueNumbers : downClueNumbers;
    const otherClueNumbers = horizontal ? downClueNumbers : acrossClueNumbers;
    const nextClueNumber = clueNumbers.find((clue) => clue > activeClue!);
    if (nextClueNumber != null) {
      setSelection(getClueStart(puzzleGrid, nextClueNumber, horizontal));
    } else {
      setSelection(getClueStart(puzzleGrid, otherClueNumbers[0], !horizontal));
    }
  }, [
    horizontal,
    acrossClueNumbers,
    downClueNumbers,
    activeClue,
    setSelection,
    puzzleGrid,
  ]);

  const toggleOrientation = useCallback(() => {
    setSelection({ row: activeRow, col: activeCol, horizontal: !horizontal });
  }, [activeCol, activeRow, horizontal, setSelection]);

  return (
    <>
      <svg viewBox={`0 0 ${width} ${height}`} className="crossword-grid">
        {Array.from({ length: height }, (_, i) => i).flatMap((row) =>
          Array.from({ length: width }, (_, i) => i).map((col) => {
            const input = inputGrid[row][col];
            return (
              <CrosswordCell
                key={`${row} ${col}`}
                row={row}
                col={col}
                input={input}
                cellInfo={puzzleGrid[row][col]}
                isActiveCell={activeRow === row && activeCol === col}
                isActiveClue={
                  (selection.horizontal
                    ? mappedAcrossClues[row][col]
                    : mappedDownClues[row][col]) === activeClue
                }
                isReferenced={
                  references.across.has(mappedAcrossClues[row][col]!) ||
                  references.down.has(mappedDownClues[row][col]!)
                }
                isWrong={
                  input !== "" &&
                  input !== solutionGrid[row][col] &&
                  (isAutoCheckEnabled || input === checkedGrid[row][col])
                }
                isRevealed={input !== "" && input === revealedGrid[row][col]}
                onClick={handleClick}
              />
            );
          }),
        )}
      </svg>
      <div className="clue-bar">
        <button
          type="button"
          className="plain-button clue-arrow"
          aria-label="Previous clue"
          onClick={goToPreviousClue}
        >
          &#10094;
        </button>
        <button
          type="button"
          className="plain-button clue-text"
          onClick={toggleOrientation}
        >
          <strong>
            {activeClue}
            {horizontal ? "A" : "D"}
          </strong>{" "}
          {clueText}
        </button>
        <button
          type="button"
          className="plain-button clue-arrow"
          aria-label="Next clue"
          onClick={goToNextClue}
        >
          &#10095;
        </button>
      </div>
    </>
  );
}
