import { useCallback, useEffect, useState } from "react";
import {
  clueWords,
  enumeration,
  MAX_DEFINITIONS,
  validateClue,
  type Clue,
} from "../../../lambda_cryptic/clue.mjs";
import { ApiError } from "../../apiRequest";
import { humanDate } from "../../builder/dates";
import Game from "../Game";
import type { EditorApi, Schedule } from "./api";
import {
  hasChanges,
  loadDraft,
  newDraft,
  saveDraft,
  withText,
  type Draft,
} from "./draft";
import Queue from "./Queue";
import WordMarks from "./WordMarks";

type Props = { api: EditorApi };

const messageOf = (e: unknown) =>
  e instanceof ApiError
    ? [e.message, ...e.errors].join(" ")
    : "Something went wrong. Try again.";

const isDate = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text);

export default function Editor({ api }: Props) {
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [notice, setNotice] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const { clue, source } = draft;

  useEffect(() => saveDraft(draft), [draft]);

  const loadSchedule = useCallback(
    () =>
      api
        .schedule()
        .then(setSchedule)
        .catch((e) => setNotice(messageOf(e))),
    [api],
  );
  useEffect(() => {
    loadSchedule();
  }, [loadSchedule]);

  const edit = (change: Partial<Clue>) => {
    setNotice("");
    setDraft((draft) => ({ ...draft, clue: { ...draft.clue, ...change } }));
  };

  const open = (next: Draft) => {
    if (
      hasChanges(draft) &&
      !confirm("Discard the changes you haven't saved?")
    ) {
      return;
    }
    setNotice("");
    setDraft(next);
    window.scrollTo({ top: 0 });
  };

  const words = clueWords(clue.clue);
  const isLive = source?.status === "published";
  const isNewDate = source?.clue.date !== clue.date;

  const errors = validateClue(clue, clue.date);
  if (!isDate(clue.date)) {
    errors.unshift("Pick a date.");
  } else if (schedule && isNewDate) {
    if (schedule.clues.some((item) => item.clue.date === clue.date)) {
      errors.unshift(`${humanDate(clue.date)} already has a clue.`);
    } else if (clue.date < schedule.firstOpenDate) {
      errors.unshift(`${humanDate(clue.date)} has already passed.`);
    }
  }

  // Runs a change to the queue, then shows how it stands.
  const run = async (action: () => Promise<string>) => {
    setIsBusy(true);
    try {
      setNotice(await action());
    } catch (e) {
      setNotice(messageOf(e));
    }
    await loadSchedule();
    setIsBusy(false);
  };

  const save = () =>
    run(async () => {
      const saved: Clue = {
        ...clue,
        clue: words.join(" "),
        indicatorNote: clue.indicatorNote.trim(),
        explanation: clue.explanation.trim(),
      };
      if (source && isNewDate) {
        await api.move(source.clue.date, clue.date);
        // It has moved, even if saving the changes then fails.
        setDraft({
          clue,
          source: {
            status: "queued",
            clue: { ...source.clue, date: clue.date },
          },
        });
      }
      const { status } = await api.save(saved);
      setDraft({ clue: saved, source: { status, clue: saved } });
      return status === "published"
        ? "Updated. Players get it within a couple of minutes."
        : `Queued for 8am on ${humanDate(saved.date)}.`;
    });

  const remove = () => {
    if (
      !source ||
      !confirm(
        `Take the clue for ${humanDate(source.clue.date)} off the queue?`,
      )
    ) {
      return;
    }
    run(async () => {
      await api.remove(source.clue.date);
      setDraft({ clue, source: null });
      return "Taken off the queue. It's still here until you start another.";
    });
  };

  const canSave =
    !isBusy && schedule !== null && errors.length === 0 && hasChanges(draft);

  return (
    <div className="editor">
      <section className="panel">
        <h2>
          {!source ? "New clue" : isLive ? "Published clue" : "Queued clue"}
        </h2>
        <label className="field">
          <span className="field-label">Date</span>
          <input
            type="date"
            value={clue.date}
            disabled={isLive}
            onChange={(e) => edit({ date: e.target.value })}
          />
        </label>
        <label className="field">
          <span className="field-label">Clue</span>
          <textarea
            rows={2}
            value={clue.clue}
            onChange={(e) => {
              const text = e.target.value;
              setNotice("");
              setDraft((draft) => ({
                ...draft,
                clue: withText(draft.clue, text),
              }));
            }}
          />
        </label>
        <label className="field">
          <span className="field-label">
            Answer {clue.answer && `(${enumeration(clue.answer)})`}
          </span>
          <input
            type="text"
            className="answer-input"
            autoComplete="off"
            spellCheck={false}
            value={clue.answer}
            onChange={(e) => edit({ answer: e.target.value.toUpperCase() })}
          />
        </label>
        {clue.definitions.map((marks, d) => (
          <WordMarks
            key={d}
            label={d === 0 ? "Definition hint" : `Definition ${d + 1}`}
            words={words}
            marks={marks}
            colour="yellow"
            onChange={(marks) =>
              edit({
                definitions: clue.definitions.map((old, i) =>
                  i === d ? marks : old,
                ),
              })
            }
          />
        ))}
        <div className="actions">
          {words.length > 0 && clue.definitions.length === 1 && (
            <button
              type="button"
              className="link-button"
              onClick={() => edit({ definitions: [[...words.keys()]] })}
            >
              Mark the whole clue (&amp;lit)
            </button>
          )}
          {clue.definitions.length < MAX_DEFINITIONS && (
            <button
              type="button"
              className="link-button"
              onClick={() => edit({ definitions: [...clue.definitions, []] })}
            >
              Add another definition
            </button>
          )}
          {clue.definitions.length > 1 && (
            <button
              type="button"
              className="link-button"
              onClick={() =>
                edit({ definitions: clue.definitions.slice(0, -1) })
              }
            >
              Remove definition {clue.definitions.length}
            </button>
          )}
        </div>
        <WordMarks
          label="Indicators hint (none is fine)"
          words={words}
          marks={clue.indicators}
          colour="blue"
          onChange={(indicators) => edit({ indicators })}
        />
        <label className="field">
          <span className="field-label">
            Note shown with the indicators (optional)
          </span>
          <input
            type="text"
            value={clue.indicatorNote}
            onChange={(e) => edit({ indicatorNote: e.target.value })}
          />
        </label>
        <label className="field">
          <span className="field-label">Explanation, shown once solved</span>
          <textarea
            rows={3}
            value={clue.explanation}
            onChange={(e) => edit({ explanation: e.target.value })}
          />
        </label>
        {errors.length > 0 && (
          <ul className="problems">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}
        <div className="actions">
          <button
            type="button"
            className="main-button"
            disabled={!canSave}
            onClick={save}
          >
            {isLive
              ? "Update live clue"
              : source
                ? isNewDate
                  ? "Move and save"
                  : "Save"
                : "Add to queue"}
          </button>
          {source?.status === "queued" && (
            <button
              type="button"
              className="link-button"
              disabled={isBusy}
              onClick={remove}
            >
              Take off the queue
            </button>
          )}
          {(source || hasChanges(draft)) && (
            <button
              type="button"
              className="link-button"
              disabled={isBusy}
              onClick={() => open(newDraft(""))}
            >
              Start another
            </button>
          )}
        </div>
        <p role="status">{notice}</p>
      </section>

      <section className="panel preview">
        <h2>Preview</h2>
        {words.length > 0 && /[A-Z]/.test(clue.answer) ? (
          <Game key={JSON.stringify(clue)} clue={clue} preview />
        ) : (
          <p className="quiet">Write the clue and its answer to try it here.</p>
        )}
      </section>

      {schedule ? (
        <Queue
          schedule={schedule}
          openDate={source?.clue.date}
          onOpen={(item) => open({ clue: item.clue, source: item })}
          onNew={(date) => open(newDraft(date))}
        />
      ) : (
        <section className="panel queue">
          <p className="quiet">Loading the queue…</p>
        </section>
      )}
    </div>
  );
}
