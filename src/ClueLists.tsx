import { useEffect, useMemo, useRef } from "react";
import type { CellSelection, CrosswordData } from "./CrosswordData";
import type { ClueReferences } from "./clueReferences";
import { getClueStart } from "./gridUtils";

type Props = {
  data: CrosswordData;
  inputGrid: Array<Array<string>>;
  selection: CellSelection;
  setSelection: (selection: CellSelection) => void;
  references: ClueReferences;
};

// Every clue, Across and Down, beside the grid on wide screens. The
// selected clue is highlighted, the one crossing the selected cell is
// marked, those the selected clue mentions are tinted, and clues with every
// cell filled are muted.
export default function ClueLists({
  data,
  inputGrid,
  selection,
  setSelection,
  references,
}: Props) {
  const { row, col, horizontal } = selection;
  const across = data.mappedAcrossClues[row]?.[col] ?? null;
  const down = data.mappedDownClues[row]?.[col] ?? null;

  const filled = useMemo(() => {
    const unfilled = { across: new Set<number>(), down: new Set<number>() };
    data.puzzle.forEach((cells, r) =>
      cells.forEach((cell, c) => {
        if (cell === "#" || inputGrid[r][c] !== "") {
          return;
        }
        const a = data.mappedAcrossClues[r][c];
        const d = data.mappedDownClues[r][c];
        if (a !== null) unfilled.across.add(a);
        if (d !== null) unfilled.down.add(d);
      }),
    );
    return {
      across: (n: number) => !unfilled.across.has(n),
      down: (n: number) => !unfilled.down.has(n),
    };
  }, [data, inputGrid]);

  const lists = [
    {
      title: "Across",
      className: "clue-list-across",
      isAcross: true,
      numbers: data.acrossClueNumbers,
      clues: data.acrossClues,
      active: horizontal ? across : null,
      crossing: horizontal ? null : across,
      referenced: references.across,
      isFilled: filled.across,
    },
    {
      title: "Down",
      className: "clue-list-down",
      isAcross: false,
      numbers: data.downClueNumbers,
      clues: data.downClues,
      active: horizontal ? null : down,
      crossing: horizontal ? down : null,
      referenced: references.down,
      isFilled: filled.down,
    },
  ];

  return (
    <section className="clue-lists" aria-label="Clues">
      {lists.map((list) => (
        <ClueList
          key={list.title}
          {...list}
          onSelect={(n) =>
            setSelection(getClueStart(data.puzzle, n, list.isAcross))
          }
        />
      ))}
    </section>
  );
}

function ClueList({
  title,
  className,
  numbers,
  clues,
  active,
  crossing,
  referenced,
  isFilled,
  onSelect,
}: {
  title: string;
  className: string;
  numbers: number[];
  clues: { [key: number]: string };
  active: number | null;
  crossing: number | null;
  referenced: Set<number>;
  isFilled: (n: number) => boolean;
  onSelect: (n: number) => void;
}) {
  const list = useRef<HTMLOListElement>(null);

  // Keep the selected (or crossing) clue in view within the list.
  const current = active ?? crossing;
  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>(`[data-clue="${current}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [current]);

  return (
    <div className={`clue-list ${className}`}>
      <h2>{title}</h2>
      <ol ref={list}>
        {numbers.map((n) => (
          <li key={n}>
            <button
              type="button"
              data-clue={n}
              className={[
                "plain-button",
                "clue-item",
                n === active && "active",
                n === crossing && "crossing",
                referenced.has(n) && "referenced",
                isFilled(n) && "filled",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-current={n === active ? "true" : undefined}
              onClick={() => onSelect(n)}
            >
              <span className="clue-item-number">{n}</span>
              <span>{clues[n]}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
