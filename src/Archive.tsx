import { useState } from "react";
import { format, isSameMonth, isValid, parseISO } from "date-fns";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { getPuzzleStatus } from "./localProgress";
import { getLatestDate } from "./publishDates";

type Props = {
  // The date of the puzzle on screen, as yyyy-MM-dd.
  currentDate: string;
  onSelect: (date: Date) => void;
};

// Older puzzles still open from their links, but aren't listed.
const FIRST_DATE = new Date(2027, 0, 1);

const getStatus = (date: Date) => getPuzzleStatus(format(date, "yyyy-MM-dd"));

// The calendar of past puzzles, marked with the player's progress.
export default function Archive({ currentDate, onSelect }: Props) {
  const [latestDate] = useState(getLatestDate);
  const hasPuzzles = latestDate >= FIRST_DATE;

  const current = parseISO(currentDate);
  const isListed =
    isValid(current) && current >= FIRST_DATE && current <= latestDate;
  const selected = isListed ? current : null;

  const [month, setMonth] = useState(
    selected ?? (hasPuzzles ? latestDate : FIRST_DATE),
  );
  const statuses = Array.from({ length: 31 }, (_, day) => {
    const date = new Date(month.getFullYear(), month.getMonth(), day + 1);
    return isSameMonth(date, month) && date >= FIRST_DATE && date <= latestDate
      ? getStatus(date)
      : null;
  });
  const count = (status: string) => statuses.filter((s) => s === status).length;

  return (
    <>
      <h3>Archives</h3>
      <DatePicker
        selected={selected}
        openToDate={month}
        onChange={(date: Date | null) => date && onSelect(date)}
        onMonthChange={setMonth}
        dayClassName={(date) =>
          date >= FIRST_DATE && date <= latestDate
            ? (getStatus(date) ?? "")
            : ""
        }
        inline
        minDate={FIRST_DATE}
        // Before the first puzzle, the range is empty: every date is grey.
        maxDate={latestDate}
      />
      {hasPuzzles ? (
        <>
          <p className="archive-counts">
            <span className="solved">{count("solved")} solved</span>
            <span className="started">{count("started")} started</span>
          </p>
          <button
            type="button"
            className="plain-button back-to-latest"
            onClick={() => onSelect(latestDate)}
          >
            Back to latest
          </button>
        </>
      ) : (
        <p className="archive-counts">
          The first puzzle comes out on 1 January at 10am
        </p>
      )}
    </>
  );
}
