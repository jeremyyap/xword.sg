import { addDays, format, parseISO } from "date-fns";
import { useFeedbackResults } from "@jeremyyap/shared/web/useFeedbackResults";
import { humanDate } from "./dates";
import { useMemo, useState } from "react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import Modal from "../Modal";
import type { BuilderApi, PuzzleStatus, Schedule } from "./api";
import Results, { ResultsKey } from "./Results";

type Props = {
  api: BuilderApi;
  schedule: Schedule | null;
  error: string | null;
  onOpenDate: (date: string) => void;
  onNewForDate: (date: string) => void;
  onHide: () => void;
};

const iso = (date: Date) => format(date, "yyyy-MM-dd");

// Published, queued and empty days at a glance. Pick a day to open its
// puzzle, or to start one for an empty day.
export default function ScheduleDialog({
  api,
  schedule,
  error,
  onOpenDate,
  onNewForDate,
  onHide,
}: Props) {
  const statuses = useMemo(
    () =>
      new Map<string, PuzzleStatus>(
        schedule?.puzzles.map((p) => [p.date, p.status]) ?? [],
      ),
    [schedule],
  );
  const published = useMemo(
    () =>
      schedule?.puzzles
        .filter((p) => p.status === "published")
        .map((p) => p.date),
    [schedule],
  );
  const results = useFeedbackResults(api, published);
  const summaries = [...results.byDate.values()].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const firstOpen = schedule?.firstOpenDate ?? iso(new Date());
  const [month, setMonth] = useState(() => parseISO(firstOpen));

  // The next 30 days from the first unpublished one.
  const upcoming = Array.from({ length: 30 }, (_, i) =>
    iso(addDays(parseISO(firstOpen), i)),
  );
  const queuedSoon = upcoming.filter((d) => statuses.get(d) === "queued");
  const nextEmpty = upcoming.find((d) => !statuses.has(d));

  const pick = (date: Date | null) => {
    if (!date) return;
    const day = iso(date);
    if (statuses.has(day)) {
      onOpenDate(day);
    } else if (day >= firstOpen) {
      onNewForDate(day);
    }
  };

  return (
    <Modal onHide={onHide}>
      <h3>Schedule</h3>
      {error && (
        <p className="builder-error" role="alert">
          {error}
        </p>
      )}
      {!schedule && !error && <p>Loading…</p>}
      {schedule && (
        <>
          <p className="builder-schedule-summary">
            {queuedSoon.length} of the next 30 days{" "}
            {queuedSoon.length === 1 ? "has" : "have"} a puzzle.
            {nextEmpty && <> The next empty day is {humanDate(nextEmpty)}.</>}
          </p>
          <div className="builder-schedule">
            <DatePicker
              inline
              selected={null}
              openToDate={month}
              onMonthChange={setMonth}
              onChange={pick}
              dayClassName={(date) => {
                const day = iso(date);
                const status = statuses.get(day);
                if (status) return `day-${status}`;
                return day >= firstOpen ? "day-empty" : "day-past";
              }}
              filterDate={(date) => {
                const day = iso(date);
                return statuses.has(day) || day >= firstOpen;
              }}
            />
          </div>
          <ul className="builder-legend">
            <li>
              <span className="day-published" /> Published
            </li>
            <li>
              <span className="day-queued" /> Queued
            </li>
            <li>
              <span className="day-empty" /> Empty
            </li>
          </ul>
          <h3 className="results-heading">What players thought</h3>
          {results.error && <p role="alert">{results.error}</p>}
          {summaries.length === 0 ? (
            !results.error && <p>No feedback yet.</p>
          ) : (
            <>
              <ResultsKey />
              <ul className="results-list">
                {summaries.map((summary) => (
                  <li key={summary.date}>
                    <button
                      type="button"
                      className="plain-button link-button"
                      onClick={() => onOpenDate(summary.date)}
                    >
                      {format(parseISO(summary.date), "EEE d MMM")}
                    </button>
                    <Results summary={summary} onRemove={results.remove} />
                  </li>
                ))}
              </ul>
            </>
          )}
          {results.loadEarlier && (
            <button
              type="button"
              className="plain-button link-button"
              onClick={results.loadEarlier}
            >
              Show earlier feedback
            </button>
          )}
        </>
      )}
    </Modal>
  );
}
