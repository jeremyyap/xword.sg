import { IconCalendarEvent, IconQuestionMark } from "@tabler/icons-react";
import { format, parseISO } from "date-fns";
import { useEffect, useState } from "react";
import type { Clue } from "../../lambda_cryptic/clue.mjs";
import Modal from "../Modal";
import Archive from "./Archive";
import Game from "./Game";
import Help from "./Help";
import { tilesFor } from "./tiles";

type State = { clue: Clue } | "loading" | "failed";

export default function Player() {
  const [date, setDate] = useState(
    () => new URLSearchParams(window.location.search).get("d") ?? "latest",
  );
  const [state, setState] = useState<State>("loading");
  const [dialog, setDialog] = useState<"help" | "archive" | null>(null);

  useEffect(() => {
    // Cancelled if the date changes before it arrives.
    const controller = new AbortController();
    fetch(`/cryptics/${encodeURIComponent(date)}.json`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Loading the clue failed: ${response.status}`);
        }
        return response.json();
      })
      .then((clue: Clue) => setState({ clue }))
      .catch(() => {
        if (controller.signal.aborted) {
          return;
        }
        // An unknown date (or a bad link) shows the latest clue instead.
        if (date === "latest") {
          setState("failed");
        } else {
          setDate("latest");
        }
      });
    return () => controller.abort();
  }, [date]);

  const open = (date: string) => {
    setDialog(null);
    setDate(date);
    const url = new URL(window.location.href);
    url.searchParams.set("d", date);
    window.history.replaceState({}, "", url);
  };

  const clue = typeof state === "object" ? state.clue : null;

  return (
    <>
      <header
        className="header"
        style={clue ? { backgroundImage: tilesFor(clue.date) } : undefined}
      >
        <button
          type="button"
          className="round-button"
          aria-label="How to play"
          onClick={() => setDialog("help")}
        >
          <IconQuestionMark size={24} />
        </button>
        <h1 className="sign">Cryptic SG</h1>
        <button
          type="button"
          className="round-button"
          aria-label="Past clues"
          onClick={() => setDialog("archive")}
        >
          <IconCalendarEvent size={24} />
        </button>
      </header>
      <main className="game">
        {clue && (
          <>
            <p className="quiet date">
              {format(parseISO(clue.date), "EEEE, d MMMM")}
            </p>
            <Game key={clue.date} clue={clue} />
          </>
        )}
        {state === "failed" && (
          <p className="message">
            There&rsquo;s no clue here yet. New ones come out at 8am.
          </p>
        )}
      </main>
      {dialog === "help" && (
        <Modal onHide={() => setDialog(null)}>
          <Help />
        </Modal>
      )}
      {dialog === "archive" && (
        <Modal onHide={() => setDialog(null)}>
          <Archive current={clue?.date} onSelect={open} />
        </Modal>
      )}
    </>
  );
}
