import type { CellSelection } from "../CrosswordData";
import type { Draft, Numbering, Slot } from "./model";

type Props = {
  draft: Draft;
  numbering: Numbering;
  selection: CellSelection;
  activeSlot: Slot | null;
  // Letters to show faintly in empty squares (a fill being browsed).
  preview?: string[][] | null;
  onCellClick: (row: number, col: number) => void;
};

// The grid being built. Unlike the player's, any square can be selected,
// blocks included, so they can be turned back into open squares.
export default function EditorGrid({
  draft,
  numbering,
  selection,
  activeSlot,
  preview,
  onCellClick,
}: Props) {
  const { width, height, cells } = draft;
  const inActiveSlot = (row: number, col: number) =>
    activeSlot?.cells.some(([r, c]) => r === row && c === col) ?? false;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="crossword-grid editor-grid"
      style={{ aspectRatio: `${width} / ${height}` }}
      role="grid"
      aria-label={`Grid, ${width} by ${height}`}
    >
      {cells.flatMap((rowCells, row) =>
        rowCells.map((cell, col) => {
          const isSelected = selection.row === row && selection.col === col;
          const className = cell.block
            ? isSelected
              ? "cell wall selected-block"
              : "cell wall"
            : isSelected
              ? "cell active-cell"
              : inActiveSlot(row, col)
                ? "cell active-clue"
                : "cell";
          const number = numbering.numbers[row][col];
          return (
            <g
              key={`${row} ${col}`}
              className={className}
              onClick={() => onCellClick(row, col)}
            >
              <rect x={col} y={row} width={1} height={1} />
              {number > 0 && (
                <text
                  x={col + 0.05}
                  y={row + 0.05}
                  dominantBaseline="hanging"
                  className="clue-number"
                >
                  {number}
                </text>
              )}
              <text
                x={col + 0.5}
                y={row + 0.55}
                textAnchor="middle"
                dominantBaseline="middle"
                className={
                  !cell.letter && preview?.[row]?.[col]
                    ? "cell-input preview-letter"
                    : "cell-input"
                }
              >
                {cell.letter || preview?.[row]?.[col] || ""}
              </text>
              {cell.circle && (
                <circle
                  cx={col + 0.5}
                  cy={row + 0.5}
                  r={0.5}
                  className="circle-mark"
                />
              )}
            </g>
          );
        }),
      )}
    </svg>
  );
}
