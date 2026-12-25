import type { JSX } from "react";
import type { CellData } from "./CrosswordData";
import { getClueNumber } from "./gridUtils";

type Props = {
  row: number;
  col: number;
  input: string;
  cellInfo: CellData;
  isActiveCell: boolean;
  isActiveClue: boolean;
  isReferenced: boolean;
  isWrong: boolean;
  isConfirmed: boolean;
  onClick: (activeCell: { row: number; col: number }) => void;
};

export default function CrosswordCell({
  row,
  col,
  cellInfo,
  isActiveCell,
  isActiveClue,
  isReferenced,
  input,
  isWrong,
  isConfirmed,
  onClick,
}: Props) {
  const clueNumber = getClueNumber(cellInfo);
  const isWall = cellInfo === "#";
  // Colours, including dark mode, are in index.css.
  const cellClass = isWall
    ? "cell wall"
    : isActiveCell
      ? "cell active-cell"
      : isActiveClue
        ? "cell active-clue"
        : isReferenced
          ? "cell referenced"
          : "cell";

  const handleClick = () => onClick({ row, col });

  const cross = (
    <g>
      <line
        x1={col}
        y1={row + 1}
        x2={col + 1}
        y2={row}
        className="wrong-mark"
      />
    </g>
  );

  return (
    <g className={cellClass} onClick={isWall ? undefined : handleClick}>
      <rect x={col} y={row} width={1} height={1} />
      {clueNumber && (
        <text
          x={col + 0.05}
          y={row + 0.05}
          dominantBaseline="hanging"
          className="clue-number"
        >
          {clueNumber}
        </text>
      )}
      <text
        x={col + 0.5}
        y={row + 0.55}
        textAnchor="middle"
        dominantBaseline="middle"
        className="cell-input"
      >
        {input}
      </text>
      {isWrong && cross}
      {isConfirmed && (
        <path
          d={`M${col + 0.76} ${row}h0.24v0.24z`}
          className="confirmed-mark"
        />
      )}
      {getCellDecoration(cellInfo, row, col)}
    </g>
  );
}

function getCellDecoration(
  cellInfo: CellData,
  row: number,
  col: number,
): JSX.Element | null {
  if (cellInfo instanceof Object) {
    if (cellInfo.style.shapebg === "circle") {
      return (
        <circle cx={col + 0.5} cy={row + 0.5} r={0.5} className="circle-mark" />
      );
    }
  }
  return null;
}
