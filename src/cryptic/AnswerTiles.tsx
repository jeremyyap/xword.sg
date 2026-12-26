import classNames from "classnames";
import type { CSSProperties } from "react";

type Props = {
  answer: string;
  letters: string[];
  selected: number | null;
  revealed: number | null;
  onSelect: (index: number) => void;
};

// One tile for each letter, grouped by word so that a long answer breaks
// between words.
export default function AnswerTiles({
  answer,
  letters,
  selected,
  revealed,
  onSelect,
}: Props) {
  const words = answer.match(/[A-Z]+-?/g) ?? [];
  const starts = words.map((_, i) =>
    words
      .slice(0, i)
      .reduce((sum, word) => sum + word.replace("-", "").length, 0),
  );
  const longest = Math.max(...words.map((word) => word.length));

  return (
    <div
      className="answer"
      role="group"
      aria-label="Your answer"
      style={{ "--longest": longest } as CSSProperties}
    >
      {words.map((word, w) => (
        <div className="answer-word" key={w}>
          {[...word].map((char, c) => {
            if (char === "-") {
              return (
                <span className="answer-hyphen" key={c}>
                  -
                </span>
              );
            }
            const index = starts[w] + c;
            return (
              <button
                key={c}
                type="button"
                className={classNames("tile", {
                  selected: index === selected,
                  revealed: index === revealed,
                })}
                aria-label={`Letter ${index + 1}: ${letters[index] || "empty"}${index === revealed ? ", revealed" : ""}`}
                aria-current={index === selected ? "true" : undefined}
                onClick={() => onSelect(index)}
              >
                {letters[index]}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
