import { format, parseISO } from "date-fns";
import { useEffect, useState } from "react";
import { clueStatus } from "./progress";

type Props = {
  current: string | undefined;
  onSelect: (date: string) => void;
};

// Past clues, newest first, with the player's progress.
export default function Archive({ current, onSelect }: Props) {
  const [dates, setDates] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/cryptics/index.json")
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Loading the dates failed: ${response.status}`);
        }
        return response.json();
      })
      .then(({ dates }: { dates: string[] }) => setDates(dates.toReversed()))
      .catch(() => setFailed(true));
  }, []);

  return (
    <>
      <h2>Past clues</h2>
      {failed && <p>They can&rsquo;t be loaded. Try again later.</p>}
      <ul className="archive">
        {dates?.map((date) => (
          <li key={date}>
            <button
              type="button"
              aria-current={date === current ? "true" : undefined}
              onClick={() => onSelect(date)}
            >
              {format(parseISO(date), "EEE, d MMM yyyy")}
              <span className="quiet">{clueStatus(date)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
