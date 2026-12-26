import { format, parseISO } from "date-fns";
import { useEffect, useEffectEvent, useState } from "react";
import Keyboard from "react-simple-keyboard";
import "react-simple-keyboard/build/css/index.css";
import {
  answerLetters,
  clueWords,
  enumeration,
  type Clue,
} from "../../lambda_cryptic/clue.mjs";
import useMediaQuery from "../useMediaQuery";
import AnswerTiles from "./AnswerTiles";
import ClueText from "./ClueText";
import HintCup from "./HintCup";
import {
  hintCount,
  loadProgress,
  newProgress,
  saveProgress,
  type Hints,
} from "./progress";

type Props = {
  clue: Clue;
  // The editor's preview: nothing is saved or shared.
  preview?: boolean;
};

const hintsText = (hints: Hints) => {
  const count = hintCount(hints);
  return count === 0
    ? "no hints"
    : `${count} ${count === 1 ? "hint" : "hints"}`;
};

// What to say about the hints used so far.
function hintNotes(clue: Clue, hints: Hints): string {
  const notes: string[] = [];
  const isLit = clue.definitions[0].length === clueWords(clue.clue).length;
  if (hints.definition && isLit) {
    notes.push("The whole clue is the definition.");
  }
  if (hints.indicators) {
    notes.push(clue.indicatorNote || defaultIndicatorNote(clue));
  }
  return notes.join(" ");
}

function defaultIndicatorNote({ definitions, indicators }: Clue): string {
  if (definitions.length === 2) {
    return "No indicators here. It's a double definition, and the second one is marked.";
  }
  if (definitions.length > 2) {
    return "No indicators here. It's a triple definition, and the other two are marked.";
  }
  return indicators.length === 0
    ? "This clue has no indicator words."
    : "The dotted words tell you what to do with the others.";
}

// Typing in the editor's fields, or behind a dialog, isn't for the tiles.
const isElsewhere = (target: EventTarget | null) =>
  document.querySelector("dialog[open]") !== null ||
  (target instanceof HTMLElement &&
    target.closest("input, textarea, select") !== null);

export default function Game({ clue, preview = false }: Props) {
  const solution = answerLetters(clue.answer);
  const [progress, setProgress] = useState(() =>
    preview ? newProgress(clue.answer) : loadProgress(clue.date, clue.answer),
  );
  const { letters, hints, solved } = progress;
  const [selected, setSelected] = useState(() =>
    Math.max(letters.indexOf(""), 0),
  );
  // Waiting for the player to pick which letter to reveal.
  const [isPicking, setIsPicking] = useState(false);
  const [isWrong, setIsWrong] = useState(false);
  const [notice, setNotice] = useState("");
  const hasTouchScreen = useMediaQuery("(pointer: coarse)");
  const isFull = letters.every(Boolean);

  useEffect(() => {
    if (!preview) {
      saveProgress(clue.date, progress);
    }
  }, [preview, clue.date, progress]);

  const setLetter = (index: number, letter: string) => {
    setIsWrong(false);
    if (index !== hints.letter) {
      setProgress((progress) => ({
        ...progress,
        letters: progress.letters.map((l, i) => (i === index ? letter : l)),
      }));
    }
  };

  const move = (by: number) =>
    setSelected((at) => Math.min(Math.max(at + by, 0), solution.length - 1));

  const type = (letter: string) => {
    setLetter(selected, letter);
    // Skip over the revealed letter, unless it's the last.
    const skips =
      selected + 1 === hints.letter && selected + 2 < solution.length;
    move(skips ? 2 : 1);
  };

  // Clears the selected tile or, if there's nothing to clear, the one before.
  const erase = () => {
    if (letters[selected] && selected !== hints.letter) {
      setLetter(selected, "");
      return;
    }
    const skips = selected - 1 === hints.letter && selected >= 2;
    const previous = Math.max(selected - (skips ? 2 : 1), 0);
    setLetter(previous, "");
    setSelected(previous);
  };

  const check = () => {
    if (!isFull) {
      return;
    }
    if (letters.join("") === solution) {
      setProgress((progress) => ({ ...progress, solved: true }));
      setIsPicking(false);
    } else {
      setIsWrong(true);
    }
  };

  const revealHint = (hint: Partial<Hints>) =>
    setProgress((progress) => ({
      ...progress,
      hints: { ...progress.hints, ...hint },
    }));

  const pick = (index: number) => {
    setSelected(index);
    if (isPicking) {
      setLetter(index, solution[index]);
      revealHint({ letter: index });
      setIsPicking(false);
    }
  };

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (solved || e.ctrlKey || e.metaKey || e.altKey || isElsewhere(e.target)) {
      return;
    }
    const button = e.target instanceof Element && e.target.closest("button");
    if (e.key === "Escape") {
      setIsPicking(false);
    } else if (e.key === "ArrowLeft") {
      move(-1);
    } else if (e.key === "ArrowRight") {
      move(1);
    } else if (e.key === "Enter") {
      // A focused button, other than a tile, does its own thing.
      if (button && !button.classList.contains("tile")) {
        return;
      }
      if (isPicking) {
        pick(selected);
      } else {
        check();
      }
    } else if (e.key === "Backspace") {
      erase();
    } else if (/^[a-z]$/i.test(e.key)) {
      type(e.key.toUpperCase());
    } else {
      return;
    }
    e.preventDefault();
  });

  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown(e);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  const share = async () => {
    const squares = [
      hints.definition && "🟨",
      hints.indicators && "🟦",
      hints.letter !== null && "🟥",
    ]
      .filter(Boolean)
      .join("");
    const text = [
      `Cryptic SG, ${format(parseISO(clue.date), "d MMM")}`,
      `“${clue.clue}” (${enumeration(clue.answer)})`,
      `Solved with ${hintsText(hints)} ${squares || "☕"}`,
    ].join("\n");
    const url = `${window.location.origin}/?d=${clue.date}`;
    try {
      if (navigator.share && hasTouchScreen) {
        await navigator.share({ text, url });
      } else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setNotice("Copied to clipboard");
      }
    } catch (e) {
      // Closing the share sheet isn't a failure.
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setNotice("Sharing didn't work. Copy the page's address instead.");
      }
    }
  };

  return (
    <>
      <ClueText
        clue={clue}
        show={solved ? { definition: true, indicators: true } : hints}
      />
      <div className={isWrong ? "wrong" : undefined}>
        <AnswerTiles
          answer={clue.answer}
          letters={letters}
          selected={solved ? null : selected}
          revealed={hints.letter}
          onSelect={pick}
        />
      </div>

      {solved ? (
        <section className="solved" role="status">
          <h2>Solved with {hintsText(hints)}!</h2>
          <p className="explanation">{clue.explanation}</p>
          {!preview && (
            <>
              <button type="button" className="main-button" onClick={share}>
                Share
              </button>
              <p className="quiet">{notice || "New clues come out at 8am."}</p>
            </>
          )}
        </section>
      ) : (
        <>
          <button
            type="button"
            className="main-button"
            disabled={!isFull}
            onClick={check}
          >
            Check
          </button>
          <p className="message" role="status">
            {isPicking
              ? "Pick a tile to reveal its letter."
              : isWrong
                ? "Not quite. Try again."
                : hintNotes(clue, hints)}
          </p>
          <div className="hints" role="group" aria-label="Hints">
            <HintCup
              label="Definition"
              colour="yellow"
              used={hints.definition}
              onClick={() => revealHint({ definition: true })}
            />
            <HintCup
              label="Indicators"
              colour="blue"
              used={hints.indicators}
              onClick={() => revealHint({ indicators: true })}
            />
            <HintCup
              label="One letter"
              colour="red"
              used={hints.letter !== null}
              pressed={isPicking}
              onClick={() => setIsPicking(!isPicking)}
            />
          </div>
          {hasTouchScreen && !preview && (
            <Keyboard
              layout={{
                default: [
                  "Q W E R T Y U I O P",
                  "A S D F G H J K L",
                  "Z X C V B N M {bksp}",
                ],
              }}
              display={{ "{bksp}": "⌫" }}
              mergeDisplay
              onKeyPress={(key) => (key === "{bksp}" ? erase() : type(key))}
            />
          )}
        </>
      )}
    </>
  );
}
