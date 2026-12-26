import {
  MAX_COMMENT,
  type FeedbackStatus,
  type Solve,
} from "@jeremyyap/shared/web/feedback";
import { useFeedback } from "@jeremyyap/shared/web/useFeedback";
import { IconThumbDown, IconThumbUp } from "@tabler/icons-react";
import { useState } from "react";

type Props = { date: string; solve: Solve };

const DIFFICULTIES = [
  ["easy", "Too easy"],
  ["right", "Just right"],
  ["hard", "Too hard"],
] as const;

const MESSAGES: Record<FeedbackStatus, string> = {
  idle: "",
  saving: "Saving…",
  saved: "Saved, thanks! Only the setter sees this.",
  failed: "That didn't save. Try again later.",
};

// Asks what the player thought, once they've solved the puzzle. Each tap is
// saved straight away, and a second tap on a choice takes it back.
export default function Feedback({ date, solve }: Props) {
  // In development, /api is the live site.
  const { feedback, status, update } = useFeedback(
    date,
    solve,
    import.meta.env.PROD,
  );
  const { difficulty, liked } = feedback;
  const [comment, setComment] = useState(feedback.comment);
  const hasStarted =
    difficulty !== null || liked !== null || feedback.comment !== "";
  const isSent = comment.trim() === feedback.comment;

  const toggleLiked = (value: boolean) =>
    update({ liked: liked === value ? null : value });

  return (
    <section className="feedback" aria-label="Feedback">
      <div className="feedback-row" role="group" aria-label="How hard was it?">
        <span className="feedback-label">How hard was it?</span>
        <div className="feedback-choices">
          {DIFFICULTIES.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={difficulty === value}
              onClick={() =>
                update({ difficulty: difficulty === value ? null : value })
              }
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="feedback-row" role="group" aria-label="Did you like it?">
        <span className="feedback-label">Did you like it?</span>
        <div className="feedback-choices">
          <button
            type="button"
            aria-label="Yes"
            aria-pressed={liked === true}
            onClick={() => toggleLiked(true)}
          >
            <IconThumbUp size={22} />
          </button>
          <button
            type="button"
            aria-label="No"
            aria-pressed={liked === false}
            onClick={() => toggleLiked(false)}
          >
            <IconThumbDown size={22} />
          </button>
        </div>
      </div>
      {hasStarted && (
        <form
          className="feedback-comment"
          onSubmit={(e) => {
            e.preventDefault();
            update({ comment: comment.trim() });
          }}
        >
          <input
            type="text"
            aria-label="Anything to add?"
            placeholder="Anything to add?"
            maxLength={MAX_COMMENT}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <button type="submit" disabled={isSent}>
            {isSent && feedback.comment ? "Sent" : "Send"}
          </button>
        </form>
      )}
      {(hasStarted || status !== "idle") && (
        <p role="status">{MESSAGES[status]}</p>
      )}
    </section>
  );
}
