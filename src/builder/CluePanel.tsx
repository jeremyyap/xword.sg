import classNames from "classnames";
import { useEffect, useRef } from "react";
import {
  type Draft,
  MAX_EXPLANATION_LENGTH,
  type Numbering,
  type Slot,
  slotPattern,
} from "./model";

type Props = {
  draft: Draft;
  numbering: Numbering;
  activeSlot: Slot | null;
  crossingSlot: Slot | null;
  onSelectSlot: (slot: Slot) => void;
  onClueChange: (key: string, text: string) => void;
  onExplanationChange: (text: string) => void;
};

export default function CluePanel({
  draft,
  numbering,
  activeSlot,
  crossingSlot,
  onSelectSlot,
  onClueChange,
  onExplanationChange,
}: Props) {
  return (
    <section className="clue-panel" aria-label="Clues">
      {(["across", "down"] as const).map((direction) => (
        <ClueColumn
          key={direction}
          title={direction === "across" ? "Across" : "Down"}
          className={`clue-list-${direction}`}
          slots={numbering[direction]}
          draft={draft}
          activeSlot={activeSlot}
          crossingSlot={crossingSlot}
          onSelectSlot={onSelectSlot}
          onClueChange={onClueChange}
        />
      ))}
      <label className="explanation-edit">
        <span>Did you know? (optional, shown after solving)</span>
        <textarea
          rows={3}
          maxLength={MAX_EXPLANATION_LENGTH}
          value={draft.explanation ?? ""}
          onChange={(e) => onExplanationChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.currentTarget.blur();
            }
          }}
        />
      </label>
    </section>
  );
}

type ColumnProps = Omit<Props, "numbering" | "onExplanationChange"> & {
  title: string;
  className: string;
  slots: Slot[];
};

function ClueColumn({
  title,
  className,
  slots,
  draft,
  activeSlot,
  crossingSlot,
  onSelectSlot,
  onClueChange,
}: ColumnProps) {
  const list = useRef<HTMLOListElement>(null);
  const current = slots.find(
    (slot) => slot === activeSlot || slot === crossingSlot,
  )?.key;

  // Keep the selected answer in view as the selection moves, scrolling only
  // the list (scrollIntoView would scroll the page too).
  useEffect(() => {
    const ol = list.current;
    const item = ol?.querySelector<HTMLElement>(`[data-slot="${current}"]`);
    if (!ol || !item) {
      return;
    }
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < ol.scrollTop) {
      ol.scrollTop = top;
    } else if (bottom > ol.scrollTop + ol.clientHeight) {
      ol.scrollTop = bottom - ol.clientHeight;
    }
  }, [current]);

  return (
    <div className={classNames("clue-list", className)}>
      <h2>{title}</h2>
      <ol ref={list}>
        {slots.map((slot) => {
          const text = draft.clues[slot.key] ?? "";
          return (
            <li
              key={slot.key}
              data-slot={slot.key}
              className={classNames("clue-edit", {
                active: slot === activeSlot,
                crossing: slot === crossingSlot,
                missing: !text.trim(),
              })}
            >
              <button
                type="button"
                className="plain-button clue-edit-answer"
                onClick={() => onSelectSlot(slot)}
              >
                <span className="clue-item-number">{slot.number}</span>
                <span className="clue-edit-pattern">
                  {slotPattern(draft.cells, slot)}
                </span>
              </button>
              <input
                type="text"
                className="clue-edit-text"
                aria-label={`Clue for ${slot.number} ${title}`}
                placeholder="Clue"
                value={text}
                onFocus={() => onSelectSlot(slot)}
                onChange={(e) => onClueChange(slot.key, e.target.value)}
                onKeyDown={(e) => {
                  // Esc goes back to typing in the grid.
                  if (e.key === "Escape") {
                    e.currentTarget.blur();
                  }
                }}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
