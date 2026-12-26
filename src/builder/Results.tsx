import type {
  Difficulty,
  FeedbackSummary,
} from "@jeremyyap/shared/lambda/feedback";
import { IconMessage, IconThumbUp } from "@tabler/icons-react";
import { useState } from "react";
import { formatTime } from "../stopwatch";

type Props = {
  summary: FeedbackSummary;
  onRemove: (date: string, id: string) => void;
};

const LABELS: [Difficulty, string][] = [
  ["easy", "Too easy"],
  ["right", "Just right"],
  ["hard", "Too hard"],
];

export const ResultsKey = () => (
  <p className="results-key">
    {LABELS.map(([value, label]) => (
      <span key={value}>
        <span className={value} /> {label}
      </span>
    ))}
  </p>
);

// What players thought of a puzzle.
export default function Results({ summary, onRemove }: Props) {
  const { date, difficulty, liked, hints, seconds, comments } = summary;
  const [isOpen, setIsOpen] = useState(false);
  const votes = liked.yes + liked.no;
  const segments = LABELS.filter(([value]) => difficulty[value] > 0);

  return (
    <div className="results">
      <div className="results-line">
        {segments.length > 0 && (
          <div
            className="results-bar"
            role="img"
            aria-label={segments
              .map(([value, label]) => `${label}: ${difficulty[value]}`)
              .join(", ")}
          >
            {segments.map(([value, label]) => (
              <span
                key={value}
                className={value}
                style={{ flexGrow: difficulty[value] }}
                title={`${label}: ${difficulty[value]}`}
              >
                {difficulty[value]}
              </span>
            ))}
          </div>
        )}
        {votes > 0 && (
          <span title={`${liked.yes} of ${votes} liked it`}>
            <IconThumbUp size={17} aria-label="Liked by" />{" "}
            {Math.round((100 * liked.yes) / votes)}%
          </span>
        )}
        {comments.length > 0 && (
          <button
            type="button"
            className="plain-button link-button"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            <IconMessage size={17} aria-label="Comments" /> {comments.length}
          </button>
        )}
      </div>
      <p className="results-solves">
        {[
          seconds !== null && `Typical time ${formatTime(seconds)}`,
          hints !== null && `${Math.round(hints * 100)}% used hints`,
        ]
          .filter(Boolean)
          .join(", ")}
      </p>
      {isOpen && comments.length > 0 && (
        <ul className="results-comments">
          {comments.map(({ id, comment, difficulty, hints, seconds }) => (
            <li key={id}>
              <span>{comment}</span>{" "}
              <span className="results-solves">
                {[
                  LABELS.find(([value]) => value === difficulty)?.[1],
                  seconds !== null && formatTime(seconds),
                  hints && "used hints",
                ]
                  .filter(Boolean)
                  .join(", ")}
              </span>{" "}
              <button
                type="button"
                className="plain-button link-button results-solves"
                onClick={() => {
                  if (confirm("Remove this player's feedback?")) {
                    onRemove(date, id);
                  }
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
