import classNames from "classnames";
import { useEffect, useMemo, useState } from "react";
import type { PastClue } from "./api";
import type { BrowsedFill } from "./BuilderApp";
import { humanDate } from "./dates";
import { type Draft, type Numbering, type Slot, slotAnswer } from "./model";
import type { WordList } from "./useWordList";
import {
  DEFAULT_NEW_SCORE,
  MIN_SUGGEST_SCORE,
  type Pattern,
  scoreLabel,
} from "./words";

// Suggestions shown at first, and added by each "Show more".
const SHOWN = 30;

// FNV-1a: a quick, stable hash for shuffling.
const hash = (text: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};
// Suggestions searched per request to the fill worker.
const BATCH = 10;

// Quick scores for the current answer.
const SCORE_CHOICES = [
  { score: 55, label: "55" },
  { score: 50, label: "50" },
  { score: 40, label: "40" },
  { score: 30, label: "30" },
  { score: 0, label: "Never" },
];

type Props = {
  draft: Draft;
  numbering: Numbering;
  activeSlot: Slot | null;
  words: WordList;
  pastClues: Record<string, PastClue[]> | null;
  autofilling: boolean;
  autofillMessage: string | null;
  onAutofill: (cleanOnly: boolean) => void;
  // Browsing fills one at a time, previewed in the grid.
  browse: {
    count: number;
    at: number;
    finding: boolean;
    // Every possible fill (true), or samples found one at a time (false).
    complete: boolean;
    message: string | null;
    fill: BrowsedFill | null;
  } | null;
  onBrowse: (cleanOnly: boolean) => void;
  onBrowseMove: (step: 1 | -1) => void;
  onBrowseUse: () => void;
  onBrowseClose: () => void;
  onFillSlot: (slot: Slot, word: string) => void;
  onUseClue: (slot: Slot, clue: string) => void;
  onSelectSlot: (slot: Slot) => void;
  onOpenWordList: () => void;
};

export default function FillPanel({
  draft,
  numbering,
  activeSlot,
  words,
  pastClues,
  autofilling,
  autofillMessage,
  onAutofill,
  browse,
  onBrowse,
  onBrowseMove,
  onBrowseUse,
  onBrowseClose,
  onFillSlot,
  onUseClue,
  onSelectSlot,
  onOpenWordList,
}: Props) {
  const [cleanOnly, setCleanOnly] = useState(false);
  // How many suggestions to show, for the answer and letters they were
  // asked for; a new answer or letter starts again at SHOWN.
  const [more, setMore] = useState<{ key: string; count: number } | null>(null);
  const { index, version } = words;
  const slots = useMemo(
    () => [...numbering.across, ...numbering.down],
    [numbering],
  );

  // Every answer in the grid, to skip repeats and list unknown words.
  const answers = useMemo(
    () =>
      slots.map((slot) => ({ slot, answer: slotAnswer(draft.cells, slot) })),
    [slots, draft.cells],
  );
  const inGrid = useMemo(
    () =>
      new Set(
        answers
          .filter(
            ({ slot, answer }) =>
              slot !== activeSlot &&
              /^[A-Z]+$/.test(answer) &&
              answer.length === slot.cells.length,
          )
          .map(({ answer }) => answer),
      ),
    [answers, activeSlot],
  );

  // The answer's letters, "" where empty; as a string for memo keys.
  const patternKey = activeSlot
    ? activeSlot.cells.map(([r, c]) => draft.cells[r][c].letter || "?").join("")
    : null;
  const moreKey = activeSlot ? `${activeSlot.key}:${patternKey}` : "";
  const shownCount = more?.key === moreKey ? more.count : SHOWN;
  const pattern: Pattern | null = patternKey
    ? [...patternKey].map((l) => (l === "?" ? "" : l))
    : null;
  const complete = pattern?.every(Boolean) ?? false;
  const current = complete && pattern ? pattern.join("") : null;

  const suggestions = useMemo(() => {
    if (!index || !activeSlot || !patternKey) return null;
    const pattern = [...patternKey].map((l) => (l === "?" ? "" : l));
    const total = index.count(pattern);
    // For each square of the answer, the crossing answer through it.
    const crossings = activeSlot.cells.map(([r, c]) => {
      const other = slots.find(
        (s) =>
          s.direction !== activeSlot.direction &&
          s.cells.some(([sr, sc]) => sr === r && sc === c),
      );
      if (!other || draft.cells[r][c].letter) return null;
      const at = other.cells.findIndex(([sr, sc]) => sr === r && sc === c);
      const base = other.cells.map(([sr, sc]) => draft.cells[sr][sc].letter);
      // The letters here that leave the crossing answer something to fit.
      const allowed = new Set<string>();
      for (let code = 65; code < 91; code++) {
        const letter = String.fromCharCode(code);
        base[at] = letter;
        if (index.hasMatch(base)) allowed.add(letter);
      }
      return allowed;
    });
    const list = index
      .matches(pattern)
      .filter((word) => !inGrid.has(word))
      .map((word) => {
        // Does this word leave every crossing answer something to fit?
        const blocked = crossings.some(
          (allowed, k) => allowed !== null && !allowed.has(word[k]),
        );
        return {
          word,
          score: index.score(word) ?? 0,
          penalty: index.penalty(word),
          rank: index.rank(word),
          // Shuffles words of the same rank, the same way each time for this
          // answer and these letters, so the list doesn't jump about.
          shuffle: hash(`${moreKey}:${word}`),
          blocked,
        };
      });
    // Workable words first, then best first, in a shuffled order within
    // each rank (rather than alphabetical).
    list.sort(
      (a, b) =>
        Number(a.blocked) - Number(b.blocked) ||
        b.rank - a.rank ||
        a.shuffle - b.shuffle,
    );
    return { total, available: list.length, list: list.slice(0, shownCount) };
    // version: the index changes in place when words are edited.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    index,
    version,
    activeSlot,
    patternKey,
    slots,
    draft.cells,
    inGrid,
    shownCount,
    moreKey,
  ]);

  // The quick check above only looks at crossing answers. In the background,
  // search the whole grid for each suggestion left and strike those that
  // leave no fill at all.
  const [deep, setDeep] = useState<{
    for: typeof suggestions;
    base: boolean | null;
    dead: Set<string>;
  } | null>(null);
  const { checkWords } = words;
  useEffect(() => {
    if (!suggestions || !activeSlot) return;
    const candidates = suggestions.list
      .filter((s) => !s.blocked)
      .map((s) => s.word);
    if (candidates.length === 0) return;
    let stale = false;
    const grid = draft.cells.map((row) =>
      row.map((cell) => (cell.block ? "#" : cell.letter)),
    );
    const fillSlots = slots.map((slot) => ({ cells: slot.cells }));
    // In small batches after a short pause, so typing doesn't queue up
    // searches, and results show as they come.
    const run = async () => {
      const dead = new Set<string>();
      let base: boolean | null = null;
      for (let at = 0; at < candidates.length && !stale; at += BATCH) {
        const words = candidates.slice(at, at + BATCH);
        const result = await checkWords(
          grid,
          fillSlots,
          activeSlot.cells,
          words,
          at === 0,
        );
        if (stale) return;
        if (at === 0) base = result.base;
        if (base === false) {
          setDeep({ for: suggestions, base, dead });
          return;
        }
        words.forEach((word, i) => {
          if (result.results[i] === false) dead.add(word);
        });
        setDeep({ for: suggestions, base, dead: new Set(dead) });
      }
    };
    const timer = setTimeout(run, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [suggestions, activeSlot, draft.cells, slots, checkWords]);
  const checked = deep?.for === suggestions ? deep : null;
  const shown = useMemo(() => {
    if (!suggestions) return null;
    const list = suggestions.list.map((s) => ({
      ...s,
      blocked: s.blocked || (checked?.dead.has(s.word) ?? false),
    }));
    list.sort((a, b) => Number(a.blocked) - Number(b.blocked));
    return list;
  }, [suggestions, checked]);

  const unknown = useMemo(() => {
    if (!index) return [];
    const seen = new Set<string>();
    return answers.filter(({ slot, answer }) => {
      if (answer.length !== slot.cells.length || !/^[A-Z]+$/.test(answer)) {
        return false;
      }
      if (seen.has(answer)) return false;
      seen.add(answer);
      return (index.score(answer) ?? 0) < MIN_SUGGEST_SCORE;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, version, answers]);

  const label = activeSlot
    ? `${activeSlot.number} ${activeSlot.direction === "across" ? "Across" : "Down"}`
    : null;
  const currentScore = current ? index?.score(current) : undefined;
  const past = current ? (pastClues?.[current] ?? []) : [];

  return (
    <section className="fill-panel" aria-label="Fill">
      {browse ? (
        <div className="fill-browse" role="region" aria-label="Browse fills">
          <p>
            {browse.fill ? (
              <>
                <strong>
                  Fill {browse.at + 1} of {browse.count}
                </strong>
                {browse.complete
                  ? browse.count === 1
                    ? " · the only possible fill"
                    : " · all possible fills, best first"
                  : " · samples: too many fills to list"}
                {" · average score "}
                {(
                  browse.fill.answers.reduce((t, a) => t + (a.score ?? 0), 0) /
                  Math.max(1, browse.fill.answers.length)
                ).toFixed(1)}
                {pastClues &&
                  (() => {
                    const repeats = browse.fill.answers.filter(
                      (a) => a.repeat,
                    ).length;
                    return repeats === 0
                      ? " · no recent repeats"
                      : ` · ${repeats} used recently`;
                  })()}
              </>
            ) : browse.finding ? (
              "Finding a fill…"
            ) : browse.message ? null : (
              "No fill to show."
            )}
          </p>
          <div className="fill-browse-actions">
            <button
              type="button"
              className="plain-button builder-tool"
              disabled={browse.at === 0 || browse.finding}
              onClick={() => onBrowseMove(-1)}
            >
              ‹ Previous
            </button>
            <button
              type="button"
              className="plain-button builder-tool"
              disabled={
                browse.finding ||
                (!browse.fill && browse.count > 0) ||
                (browse.complete && browse.at >= browse.count - 1)
              }
              onClick={() => onBrowseMove(1)}
            >
              {browse.finding ? "Finding…" : "Next ›"}
            </button>
            <button
              type="button"
              className="plain-button builder-tool builder-use-fill"
              disabled={!browse.fill || browse.finding}
              onClick={onBrowseUse}
            >
              Use this fill
            </button>
            <button
              type="button"
              className="plain-button link-button"
              onClick={onBrowseClose}
            >
              Close
            </button>
          </div>
          {browse.message && (
            <p className="fill-message" role="status">
              {browse.message}
            </p>
          )}
          {browse.fill && (
            <ul className="fill-browse-answers">
              {browse.fill.answers.map(({ word, score }) => (
                <li key={word}>
                  <span>{word}</span>
                  <span className="fill-score">{score ?? "–"}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="fill-autofill">
          <button
            type="button"
            className="plain-button builder-tool"
            disabled={words.status !== "ready" || autofilling}
            onClick={() => onAutofill(cleanOnly)}
          >
            {autofilling ? "Filling…" : "Autofill empty squares"}
          </button>
          <button
            type="button"
            className="plain-button builder-tool"
            disabled={words.status !== "ready" || autofilling}
            onClick={() => onBrowse(cleanOnly)}
          >
            Browse fills
          </button>
          <label className="builder-toggle">
            <input
              type="checkbox"
              checked={cleanOnly}
              onChange={(e) => setCleanOnly(e.target.checked)}
            />
            Clean words only (50+)
          </label>
          {autofillMessage && (
            <p className="fill-message" role="status">
              {autofillMessage}
            </p>
          )}
        </div>
      )}

      {words.pending.size > 0 && (
        <p className="fill-pending">
          {words.pending.size} word list change
          {words.pending.size === 1 ? "" : "s"} not saved.{" "}
          <button
            type="button"
            className="plain-button link-button"
            disabled={words.saving}
            onClick={words.save}
          >
            {words.saving ? "Saving…" : "Save word list"}
          </button>
        </p>
      )}
      {words.error && (
        <p className="builder-error" role="alert">
          {words.error}
        </p>
      )}

      {words.status === "loading" && <p>Loading your word list…</p>}
      {words.status === "missing" && (
        <p>There&rsquo;s no word list on the server yet.</p>
      )}
      {words.status === "error" && (
        <p>
          The word list didn&rsquo;t load.{" "}
          <button
            type="button"
            className="plain-button link-button"
            onClick={words.reload}
          >
            Try again
          </button>
        </p>
      )}

      {!activeSlot && <p>Select an answer in the grid.</p>}

      {activeSlot && words.status === "ready" && (
        <>
          <h3 className="fill-heading">
            {label}{" "}
            <span className="fill-pattern">
              {pattern!.map((l) => l || "·").join("")}
            </span>
          </h3>

          {current && (
            <div className="fill-current">
              <p>
                <strong>{current}</strong>: {scoreLabel(currentScore)}
                {index && index.penalty(current) > 0 && (
                  <>
                    {" "}
                    · used before, so fill ranks it {index.penalty(
                      current,
                    )}{" "}
                    lower
                  </>
                )}
              </p>
              <div
                className="fill-scores"
                role="group"
                aria-label={`Score for ${current}`}
              >
                {SCORE_CHOICES.map(({ score, label: text }) => (
                  <button
                    key={score}
                    type="button"
                    className="plain-button builder-tool"
                    aria-pressed={currentScore === score}
                    onClick={() => words.setScore(current, score)}
                  >
                    {text}
                  </button>
                ))}
              </div>
              {past.length > 0 && (
                <>
                  <h4 className="builder-subhead">
                    Clued before ({past.length})
                  </h4>
                  <ul className="fill-past">
                    {past.map(({ date, clue }) => (
                      <li key={`${date}:${clue}`}>
                        <button
                          type="button"
                          className="plain-button link-button"
                          title="Use this clue"
                          onClick={() => onUseClue(activeSlot, clue)}
                        >
                          {clue}
                        </button>{" "}
                        <span className="fill-date">{humanDate(date)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {suggestions && !current && (
            <>
              <h4 className="builder-subhead">
                {suggestions.total === 0
                  ? "Nothing in your list fits"
                  : `${suggestions.total.toLocaleString()} fit${suggestions.total === 1 ? "s" : ""}`}
              </h4>
              {checked?.base === false && (
                <p className="fill-note">
                  The rest of the grid can't be filled as it is, whatever goes
                  here. Change a crossing answer or add a block.
                </p>
              )}
              <ol className="fill-suggestions">
                {shown?.map(({ word, score, penalty, blocked }) => (
                  <li key={word}>
                    <button
                      type="button"
                      className={classNames("plain-button fill-word", {
                        blocked,
                      })}
                      title={
                        [
                          blocked && "Leaves no way to fill the grid",
                          penalty > 0 && `Used before: ranked ${penalty} lower`,
                        ]
                          .filter(Boolean)
                          .join(". ") || undefined
                      }
                      onClick={() => onFillSlot(activeSlot, word)}
                    >
                      <span>{word}</span>
                      <span className="fill-score">
                        {score}
                        {penalty > 0 && (
                          <span className="fill-repeat"> −{penalty}</span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              {suggestions.available > suggestions.list.length && (
                <button
                  type="button"
                  className="plain-button link-button fill-more"
                  onClick={() =>
                    setMore({ key: moreKey, count: shownCount + SHOWN })
                  }
                >
                  Show more
                </button>
              )}
            </>
          )}
        </>
      )}

      {unknown.length > 0 && words.status === "ready" && (
        <div className="fill-unknown">
          <h4 className="builder-subhead">
            Not in your list, or not suggested
          </h4>
          <ul>
            {unknown.map(({ slot, answer }) => (
              <li key={answer}>
                <button
                  type="button"
                  className="plain-button link-button"
                  onClick={() => onSelectSlot(slot)}
                >
                  {answer}
                </button>{" "}
                <span className="fill-date">
                  {scoreLabel(index?.score(answer))}
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="plain-button builder-tool"
            onClick={() =>
              unknown.forEach(({ answer }) =>
                words.setScore(answer, DEFAULT_NEW_SCORE),
              )
            }
          >
            Set all to {DEFAULT_NEW_SCORE}
          </button>
        </div>
      )}

      <p className="builder-help">
        <button
          type="button"
          className="plain-button link-button"
          onClick={onOpenWordList}
        >
          Word list
        </button>
        : {words.count.toLocaleString()} words. Struck-out suggestions leave no
        way to fill the rest of the grid.
        {pastClues &&
          " Red numbers like −16 mark words used in past puzzles: suggestions, autofill and Browse rank them that much lower, more if used recently or often."}
      </p>
    </section>
  );
}
