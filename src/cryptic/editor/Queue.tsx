import classNames from "classnames";
import { addDays, format, parseISO } from "date-fns";
import type { Schedule, ScheduledClue } from "./api";

type Props = {
  schedule: Schedule;
  // The date of the saved clue being edited, if any.
  openDate: string | undefined;
  onOpen: (clue: ScheduledClue) => void;
  onNew: (date: string) => void;
};

// Always show at least this many days ahead.
const DAYS_AHEAD = 14;
const dayName = (date: string) => format(parseISO(date), "EEE d MMM");

// The days to come, with their clues or gaps, then the published clues.
export default function Queue({ schedule, openDate, onOpen, onNew }: Props) {
  const { clues, firstOpenDate } = schedule;
  const queued = clues.filter(({ status }) => status === "queued");
  const published = clues
    .filter(({ status }) => status === "published")
    .toReversed();

  const byDate = new Map(queued.map((item) => [item.clue.date, item]));
  const lastQueued = queued.at(-1)?.clue.date ?? "";
  const days: string[] = [];
  for (let i = 0; i < DAYS_AHEAD || days[days.length - 1] < lastQueued; i++) {
    days.push(format(addDays(parseISO(firstOpenDate), i), "yyyy-MM-dd"));
  }
  const nextGap = days.find((day) => !byDate.has(day));

  const row = (item: ScheduledClue) => (
    <li key={item.clue.date}>
      <button
        type="button"
        className={classNames("queue-day", item.status)}
        aria-current={item.clue.date === openDate ? "true" : undefined}
        onClick={() => onOpen(item)}
      >
        <span className="queue-date">{dayName(item.clue.date)}</span>
        <span>{item.clue.clue}</span>
        <strong>{item.clue.answer}</strong>
      </button>
    </li>
  );

  return (
    <section className="panel queue">
      <h2>Queue</h2>
      <p className="quiet">
        {queued.length} {queued.length === 1 ? "clue" : "clues"} queued.
        {nextGap && ` The next empty day is ${dayName(nextGap)}.`} A clue stays
        up through any empty days after it.
      </p>
      <ul>
        {days.map((day) => {
          const item = byDate.get(day);
          return item ? (
            row(item)
          ) : (
            <li key={day}>
              <button
                type="button"
                className="queue-day empty"
                onClick={() => onNew(day)}
              >
                <span className="queue-date">{dayName(day)}</span>
                <span>Add a clue</span>
              </button>
            </li>
          );
        })}
      </ul>
      {published.length > 0 && (
        <>
          <h2>Published</h2>
          <ul>{published.map(row)}</ul>
        </>
      )}
    </section>
  );
}
