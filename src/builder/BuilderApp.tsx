import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCalendarEvent,
  IconCircle,
  IconDeviceFloppy,
  IconDownload,
  IconEraser,
  IconFilePlus,
  IconFolderOpen,
  IconPlayerPlay,
  IconSquareFilled,
} from "@tabler/icons-react";
import classNames from "classnames";
import { format } from "date-fns";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
} from "react";
import App from "../App";
import type { CellSelection } from "../CrosswordData";
import { ApiError, type BuilderApi, type Schedule } from "./api";
import CluePanel from "./CluePanel";
import { humanDate } from "./dates";
import { loadCurrentDraft, loadDrafts, saveDraft } from "./drafts";
import EditorGrid from "./EditorGrid";
import FillPanel from "./FillPanel";
import {
  checkDraft,
  type Direction,
  type Draft,
  fromIpuz,
  newDraft,
  normalizeIpuz,
  numberGrid,
  type Slot,
  slotAt,
  toggleBlock,
  toIpuz,
  updateCell,
} from "./model";
import NewDialog from "./NewDialog";
import OpenDialog from "./OpenDialog";
import SaveDialog from "./SaveDialog";
import { planSave } from "./savePlan";
import ScheduleDialog from "./ScheduleDialog";
import { usePastClues, useWordList } from "./useWordList";
import { repeatPenalties } from "./words";
import WordListDialog from "./WordListDialog";

const HISTORY_LIMIT = 200;

// A complete fill being previewed, and the answers it adds.
export type BrowsedFill = {
  letters: string[][];
  answers: { word: string; score: number | undefined; repeat: boolean }[];
};

// Browsing fills of `base`: shown one at a time without changing it.
type Browse = {
  base: Draft;
  minScore: number;
  // true: `fills` is every possible fill, best first. false: they're
  // samples, found one at a time as you go.
  complete: boolean;
  fills: BrowsedFill[];
  at: number;
  finding: boolean;
  message: string | null;
};

type History = { past: Draft[]; present: Draft; future: Draft[] };

const startHistory = (draft: Draft): History => ({
  past: [],
  present: draft,
  future: [],
});

const dirOf = (selection: CellSelection): Direction =>
  selection.horizontal ? "across" : "down";

// Typing into a text field (a clue, the date) shouldn't also edit the grid.
const isTextField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

type Props = {
  // The builder API, for editors. null is the public builder: no saving,
  // schedule or past clues, and a word list kept in the browser.
  api: BuilderApi | null;
  // Who's logged in, shown beside Log out; null if nobody is.
  account: string | null;
  // A logged-in account that isn't an editor: its ID, to add if it should be.
  accountId?: string;
  onLogIn?: () => void;
  onLogOut?: () => void;
};

// Whether a draft differs from the copy it was opened from or saved as.
const hasUnsavedChanges = (draft: Draft) =>
  !draft.source ||
  draft.source.date !== draft.title ||
  JSON.stringify(toIpuz(draft)) !== JSON.stringify(draft.source.puzzle);

export default function BuilderApp({
  api,
  account,
  accountId,
  onLogIn,
  onLogOut,
}: Props) {
  const editor = api !== null;
  // Puzzles the public makes aren't by Xword SG's editors.
  const blankDraft = (width: number, height: number) =>
    editor ? newDraft(width, height) : newDraft(width, height, "");
  const [history, setHistory] = useState<History>(() =>
    startHistory(loadCurrentDraft() ?? blankDraft(5, 5)),
  );
  const [copiedId, setCopiedId] = useState(false);
  const draft = history.present;
  const [selection, setSelection] = useState<CellSelection>({
    row: 0,
    col: 0,
    horizontal: true,
  });
  const [dialog, setDialog] = useState<
    "new" | "open" | "schedule" | "save" | "words" | null
  >(null);
  // The right-hand side: fill help (the first step), or clue editing.
  const [side, setSide] = useState<"fill" | "clues">("fill");
  const words = useWordList(api);
  const pastClues = usePastClues(api);
  // Rank answers from past puzzles lower when filling (editors only: the
  // public has no past clues).
  const { setPenalties } = words;
  const savedDate = draft.source?.date ?? "";
  useEffect(() => {
    if (!pastClues.clues) return;
    setPenalties(
      repeatPenalties(
        pastClues.clues,
        format(new Date(), "yyyy-MM-dd"),
        // A saved puzzle's own answers aren't repeats.
        savedDate,
      ),
    );
  }, [pastClues.clues, savedDate, setPenalties]);
  const [autofilling, setAutofilling] = useState(false);
  const [autofillMessage, setAutofillMessage] = useState<string | null>(null);
  const [browse, setBrowse] = useState<Browse | null>(null);
  // Any change to the grid ends browsing: the fills were for the old one.
  const activeBrowse = browse && browse.base === draft ? browse : null;
  // The empty day a new puzzle is for, when started from the schedule.
  const [newFor, setNewFor] = useState<string>();
  const [isPreview, setIsPreview] = useState(false);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSchedule = useCallback(
    () =>
      (api ? api.schedule() : Promise.reject(new Error("public")))
        .then((result) => {
          setSchedule(result);
          setScheduleError(null);
          return result;
        })
        .catch((e) => {
          if (!api) return null;
          setScheduleError(
            e instanceof ApiError ? e.message : "The schedule can't be loaded.",
          );
          return null;
        }),
    [api],
  );

  useEffect(() => {
    if (api) loadSchedule();
  }, [api, loadSchedule]);

  const numbering = useMemo(() => numberGrid(draft.cells), [draft.cells]);
  // The public has no publish date to choose.
  const issues = useMemo(
    () =>
      checkDraft(draft).filter(
        (issue) => editor || !/publish date/.test(issue.message),
      ),
    [draft, editor],
  );
  const errors = issues.filter((issue) => issue.level === "error");

  const activeSlot = slotAt(
    numbering,
    selection.row,
    selection.col,
    dirOf(selection),
  );
  const crossingSlot = slotAt(
    numbering,
    selection.row,
    selection.col,
    selection.horizontal ? "down" : "across",
  );

  // Every change is kept in this browser straight away.
  useEffect(() => {
    saveDraft(draft);
  }, [draft]);

  // A grid change that Undo can reverse.
  const edit = useCallback((change: (draft: Draft) => Draft) => {
    setHistory(({ past, present }) => {
      const next = { ...change(present), updatedAt: Date.now() };
      return {
        past: [...past, present].slice(-HISTORY_LIMIT),
        present: next,
        future: [],
      };
    });
  }, []);

  // Clue text and details: the text field's own undo covers these.
  const editInPlace = useCallback((change: (draft: Draft) => Draft) => {
    setHistory((history) => ({
      ...history,
      present: { ...change(history.present), updatedAt: Date.now() },
    }));
  }, []);

  // Puts a word into an answer, as one undoable change.
  const fillSlot = useCallback(
    (slot: Slot, word: string) =>
      edit((d) =>
        slot.cells.reduce(
          (next, [r, c], k) => updateCell(next, r, c, { letter: word[k] }),
          d,
        ),
      ),
    [edit],
  );

  const runAutofill = async (cleanOnly: boolean) => {
    setAutofilling(true);
    setAutofillMessage(null);
    const start = draft;
    const grid = start.cells.map((row) =>
      row.map((cell) => (cell.block ? "#" : cell.letter)),
    );
    const slots = [...numbering.across, ...numbering.down].map((slot) => ({
      cells: slot.cells,
    }));
    const result = await words.autofill(grid, slots, cleanOnly ? 50 : 40);
    setAutofilling(false);
    if (!result.ok) {
      setAutofillMessage(result.reason);
      return;
    }
    // Leave it alone if the grid changed while filling.
    edit((d) =>
      d !== start
        ? d
        : {
            ...d,
            cells: d.cells.map((row, r) =>
              row.map((cell, c) =>
                cell.block ? cell : { ...cell, letter: result.letters[r][c] },
              ),
            ),
          },
    );
    setAutofillMessage(
      `Filled ${result.words} answer${result.words === 1 ? "" : "s"}. Undo takes it back.`,
    );
  };

  // The grid and answers of `base`, as the fill search takes them.
  const fillInput = (base: Draft) => {
    const { across, down } = numberGrid(base.cells);
    const slots = [...across, ...down];
    const grid = base.cells.map((row) =>
      row.map((cell) => (cell.block ? "#" : cell.letter)),
    );
    // A fill's new answers: those with an empty square in `base`.
    const toFill = (letters: string[][]): BrowsedFill => ({
      letters,
      answers: slots
        .filter((slot) => slot.cells.some(([r, c]) => !base.cells[r][c].letter))
        .map((slot) => {
          const word = slot.cells.map(([r, c]) => letters[r][c]).join("");
          return {
            word,
            score: words.index?.score(word),
            repeat: (words.index?.penalty(word) ?? 0) > 0,
          };
        }),
    });
    return { slots, grid, toFill };
  };

  // Finds a fill of `base` unlike the ones already shown.
  const findFill = async (
    base: Draft,
    minScore: number,
    previous: BrowsedFill[],
  ): Promise<BrowsedFill | string> => {
    const { slots, grid, toFill } = fillInput(base);
    const avoid = previous.flatMap((fill) => fill.answers.map((a) => a.word));
    const result = await words.autofill(
      grid,
      slots.map((slot) => ({ cells: slot.cells })),
      minScore,
      avoid,
    );
    if (!result.ok) {
      return previous.length > 0
        ? "No more different fills found."
        : result.reason;
    }
    const key = result.letters.flat().join("");
    if (previous.some((fill) => fill.letters.flat().join("") === key)) {
      return "No more different fills found.";
    }
    return toFill(result.letters);
  };

  const browseTo = async (current: Browse, at: number) => {
    if (at < current.fills.length) {
      setBrowse({ ...current, at, message: null });
      return;
    }
    if (current.complete) return; // that was the last one
    setBrowse({ ...current, finding: true, message: null });
    const found = await findFill(current.base, current.minScore, current.fills);
    setBrowse((latest) => {
      if (!latest || latest.base !== current.base) return latest;
      return typeof found === "string"
        ? { ...latest, finding: false, message: found }
        : {
            ...latest,
            fills: [...latest.fills, found],
            at: latest.fills.length,
            finding: false,
            message: null,
          };
    });
  };

  // Lists every fill when there are few enough; otherwise samples them.
  const startBrowse = async (cleanOnly: boolean) => {
    setAutofillMessage(null);
    const base = draft;
    const minScore = cleanOnly ? 50 : 40;
    const start: Browse = {
      base,
      minScore,
      complete: false,
      fills: [],
      at: 0,
      finding: true,
      message: null,
    };
    setBrowse(start);
    const { slots, grid, toFill } = fillInput(base);
    const list = await words.listFills(
      grid,
      slots.map((slot) => ({ cells: slot.cells })),
      minScore,
    );
    if (!list.complete) {
      browseTo(start, 0);
      return;
    }
    setBrowse((latest) =>
      !latest || latest.base !== base
        ? latest
        : {
            ...latest,
            complete: true,
            fills: list.fills.map(toFill),
            finding: false,
            message:
              list.fills.length > 0
                ? null
                : grid.flat().includes("")
                  ? `No fill exists with these letters and blocks${cleanOnly ? " using clean words (50+)" : ""}.`
                  : "There are no empty squares to fill.",
          },
    );
  };

  const useBrowsedFill = () => {
    if (!activeBrowse) return;
    const fill = activeBrowse.fills[activeBrowse.at];
    if (!fill) return;
    const base = activeBrowse.base;
    edit((d) =>
      d !== base
        ? d
        : {
            ...d,
            cells: d.cells.map((row, r) =>
              row.map((cell, c) =>
                cell.block ? cell : { ...cell, letter: fill.letters[r][c] },
              ),
            ),
          },
    );
    setBrowse(null);
    setAutofillMessage(`Used fill ${activeBrowse.at + 1}. Undo takes it back.`);
  };

  const undo = useCallback(
    () =>
      setHistory(({ past, present, future }) =>
        past.length === 0
          ? { past, present, future }
          : {
              past: past.slice(0, -1),
              present: past[past.length - 1],
              future: [present, ...future],
            },
      ),
    [],
  );
  const redo = useCallback(
    () =>
      setHistory(({ past, present, future }) =>
        future.length === 0
          ? { past, present, future }
          : {
              past: [...past, present],
              present: future[0],
              future: future.slice(1),
            },
      ),
    [],
  );

  const openDraft = useCallback((next: Draft) => {
    setHistory(startHistory(next));
    setSelection({ row: 0, col: 0, horizontal: true });
    setDialog(null);
    setNotice(null);
  }, []);

  // Opens the saved puzzle for a date. A draft of it with changes that
  // haven't been saved is offered first, rather than silently replaced.
  const openFromServer = async (date: string): Promise<string | null> => {
    if (!api) return "Log in as an editor to open saved puzzles.";
    try {
      const { status, puzzle } = await api.get(date);
      const saved = normalizeIpuz(puzzle, date);
      const existing = Object.values(loadDrafts()).find(
        (d) => d.source?.date === date,
      );
      if (
        existing &&
        hasUnsavedChanges(existing) &&
        confirm(
          `You have unsaved changes to ${humanDate(date)} in a draft. Open the draft? (Cancel opens the saved puzzle instead, replacing the draft.)`,
        )
      ) {
        openDraft(existing);
        return null;
      }
      openDraft({
        ...fromIpuz(saved),
        id: existing?.id ?? fromIpuz(saved).id,
        title: date,
        source: { date, status, puzzle: saved },
      });
      return null;
    } catch (e) {
      return e instanceof ApiError ? e.message : "That puzzle can't be opened.";
    }
  };

  const unsaved = hasUnsavedChanges(draft);
  const savePlan = schedule ? planSave(draft, schedule) : null;

  const removeFromQueue = async () => {
    const source = draft.source;
    if (
      !api ||
      !source ||
      !confirm(
        `Remove the puzzle queued for ${humanDate(source.date)}? It stays here as a draft.`,
      )
    ) {
      return;
    }
    try {
      await api.remove(source.date);
      editInPlace((d) => ({ ...d, source: undefined }));
      setNotice(`Removed from ${humanDate(source.date)}.`);
      loadSchedule();
    } catch (e) {
      setNotice(
        e instanceof ApiError ? e.message : "Removing it failed. Try again.",
      );
    }
  };

  const inGrid = (row: number, col: number) =>
    row >= 0 && row < draft.height && col >= 0 && col < draft.width;

  // One step along the current direction, staying on the grid.
  const step = (from: CellSelection, by: number): CellSelection => {
    const row = from.row + (from.horizontal ? 0 : by);
    const col = from.col + (from.horizontal ? by : 0);
    return inGrid(row, col) ? { ...from, row, col } : from;
  };

  const handleCellClick = (row: number, col: number) => {
    setSelection((current) => {
      if (current.row === row && current.col === col) {
        return { ...current, horizontal: !current.horizontal };
      }
      // Pick the direction that has an answer here, if only one does.
      const here = slotAt(numbering, row, col, dirOf(current));
      const other = slotAt(
        numbering,
        row,
        col,
        current.horizontal ? "down" : "across",
      );
      const horizontal =
        !here && other ? !current.horizontal : current.horizontal;
      return { row, col, horizontal };
    });
  };

  const selectSlot = useCallback((slot: Slot) => {
    setSelection({
      row: slot.row,
      col: slot.col,
      horizontal: slot.direction === "across",
    });
  }, []);

  const typeLetter = (letter: string) => {
    const { row, col } = selection;
    edit((d) => {
      const opened = d.cells[row][col].block ? toggleBlock(d, row, col) : d;
      return updateCell(opened, row, col, { letter });
    });
    const next = step(selection, 1);
    if (!draft.cells[next.row][next.col].block) {
      setSelection(next);
    }
  };

  const erase = () => {
    const { row, col } = selection;
    const cell = draft.cells[row][col];
    if (cell.letter) {
      edit((d) => updateCell(d, row, col, { letter: "" }));
      return;
    }
    const back = step(selection, -1);
    if (back !== selection && !draft.cells[back.row][back.col].block) {
      setSelection(back);
      edit((d) => updateCell(d, back.row, back.col, { letter: "" }));
    }
  };

  const toggleBlockHere = () => {
    edit((d) => toggleBlock(d, selection.row, selection.col));
  };

  const toggleCircleHere = () => {
    const { row, col } = selection;
    if (!draft.cells[row][col].block) {
      edit((d) =>
        updateCell(d, row, col, { circle: !d.cells[row][col].circle }),
      );
    }
  };

  const clearLetters = () =>
    edit((d) => ({
      ...d,
      cells: d.cells.map((row) => row.map((cell) => ({ ...cell, letter: "" }))),
    }));

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (isPreview || dialog || isTextField(e.target)) {
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) {
        redo();
      } else {
        undo();
      }
      return;
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
      return;
    }
    if (mod || e.altKey) {
      return;
    }

    const arrows: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    if (e.key in arrows) {
      e.preventDefault();
      const [dr, dc] = arrows[e.key];
      const horizontal = dc !== 0;
      setSelection((current) => {
        // The first press across the current direction just turns.
        if (horizontal !== current.horizontal) {
          return { ...current, horizontal };
        }
        const row = current.row + dr;
        const col = current.col + dc;
        return inGrid(row, col) ? { ...current, row, col } : current;
      });
    } else if (e.key === "Enter") {
      e.preventDefault();
      setSelection((current) => ({
        ...current,
        horizontal: !current.horizontal,
      }));
    } else if (e.key === "Backspace") {
      e.preventDefault();
      erase();
    } else if (e.key === "Delete") {
      e.preventDefault();
      edit((d) => updateCell(d, selection.row, selection.col, { letter: "" }));
    } else if (e.key === "." || e.key === " ") {
      e.preventDefault();
      toggleBlockHere();
      setSelection((current) => step(current, 1));
    } else if (/^[a-z]$/i.test(e.key)) {
      e.preventDefault();
      typeLetter(e.key.toUpperCase());
    }
  });

  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown(e);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  const exportIpuz = () => {
    const blob = new Blob([JSON.stringify(toIpuz(draft))], {
      type: "application/json",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${draft.title || "draft"}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  if (isPreview) {
    return (
      <App
        key={draft.updatedAt}
        ipuzData={toIpuz(draft)}
        preview={{ onExit: () => setIsPreview(false) }}
      />
    );
  }

  return (
    <div className="builder">
      <header className="builder-header">
        <a
          className="header-title builder-title"
          href="/"
          title="Play today's puzzle"
        >
          Xword{"\u00a0"}
          <span>SG</span> <small>builder</small>
        </a>
        <button
          type="button"
          className="plain-button builder-action"
          onClick={() => setDialog("new")}
        >
          <IconFilePlus size={22} /> New
        </button>
        <button
          type="button"
          className="plain-button builder-action"
          onClick={() => setDialog("open")}
        >
          <IconFolderOpen size={22} /> Open
        </button>
        {editor && (
          <>
            <button
              type="button"
              className="plain-button builder-action"
              onClick={() => {
                setDialog("schedule");
                loadSchedule();
              }}
            >
              <IconCalendarEvent size={22} /> Schedule
            </button>
            <button
              type="button"
              className="plain-button builder-action builder-save-action"
              disabled={errors.length > 0 || !unsaved || !savePlan}
              title={
                errors.length > 0
                  ? "Fix the checks below first"
                  : !unsaved
                    ? "No changes to save"
                    : undefined
              }
              onClick={() => setDialog("save")}
            >
              <IconDeviceFloppy size={22} /> Save
            </button>
          </>
        )}
        <button
          type="button"
          className="plain-button builder-action"
          onClick={exportIpuz}
        >
          <IconDownload size={22} /> Export
        </button>
        <button
          type="button"
          className="plain-button builder-action builder-preview"
          onClick={() => setIsPreview(true)}
        >
          <IconPlayerPlay size={22} /> Preview
        </button>
      </header>

      <div className="builder-bar">
        {editor ? (
          <label className="builder-field">
            <span>Date</span>
            <input
              type="date"
              value={draft.title}
              onChange={(e) =>
                editInPlace((d) => ({ ...d, title: e.target.value }))
              }
            />
          </label>
        ) : (
          <label className="builder-field builder-author">
            <span>Title</span>
            <input
              type="text"
              value={draft.title}
              onChange={(e) =>
                editInPlace((d) => ({ ...d, title: e.target.value }))
              }
            />
          </label>
        )}
        <label className="builder-field builder-author">
          <span>Author</span>
          <input
            type="text"
            value={draft.author}
            onChange={(e) =>
              editInPlace((d) => ({ ...d, author: e.target.value }))
            }
          />
        </label>
        <span className="builder-size">
          {draft.width}×{draft.height}
        </span>
        <label className="builder-toggle">
          <input
            type="checkbox"
            checked={draft.symmetric}
            onChange={(e) =>
              editInPlace((d) => ({ ...d, symmetric: e.target.checked }))
            }
          />
          Symmetric blocks
        </label>
        <span className="builder-account">
          {account ? (
            <>
              {account}
              {accountId && (
                <>
                  {" "}
                  (not an editor:{" "}
                  <button
                    type="button"
                    className="plain-button link-button"
                    title={accountId}
                    onClick={() =>
                      navigator.clipboard
                        .writeText(accountId)
                        .then(() => setCopiedId(true))
                    }
                  >
                    {copiedId ? "ID copied" : "copy ID"}
                  </button>
                  )
                </>
              )}{" "}
              <button
                type="button"
                className="plain-button link-button"
                onClick={onLogOut}
              >
                Log out
              </button>
            </>
          ) : (
            <button
              type="button"
              className="plain-button link-button"
              onClick={onLogIn}
            >
              Editor log in
            </button>
          )}
        </span>
      </div>

      <div className="builder-status" role="status">
        {editor ? (
          <span
            className={classNames("builder-status-chip", draft.source?.status)}
          >
            {draft.source
              ? `${draft.source.status === "published" ? "Published" : "Queued"} · ${humanDate(draft.source.date)}`
              : "Not scheduled"}
          </span>
        ) : (
          <span className="builder-status-chip">
            {draft.width}×{draft.height} puzzle
          </span>
        )}
        {editor && draft.source && unsaved && <span>Unsaved changes</span>}
        {editor &&
          draft.source?.status === "queued" &&
          draft.source.date === draft.title && (
            <button
              type="button"
              className="plain-button link-button"
              onClick={removeFromQueue}
            >
              Remove from queue
            </button>
          )}
        {notice && <span className="builder-notice">{notice}</span>}
      </div>

      <div className="builder-tools" role="toolbar" aria-label="Grid tools">
        <button
          type="button"
          className="plain-button builder-tool"
          onClick={toggleBlockHere}
          title="Toggle block (. or Space)"
        >
          <IconSquareFilled size={20} /> Block
        </button>
        <button
          type="button"
          className="plain-button builder-tool"
          onClick={toggleCircleHere}
          title="Toggle circle"
        >
          <IconCircle size={20} /> Circle
        </button>
        <button
          type="button"
          className="plain-button builder-tool"
          onClick={clearLetters}
        >
          <IconEraser size={20} /> Clear letters
        </button>
        <button
          type="button"
          className="plain-button builder-tool"
          onClick={undo}
          disabled={history.past.length === 0}
          title="Undo (Ctrl+Z)"
        >
          <IconArrowBackUp size={20} /> Undo
        </button>
        <button
          type="button"
          className="plain-button builder-tool"
          onClick={redo}
          disabled={history.future.length === 0}
          title="Redo (Ctrl+Shift+Z)"
        >
          <IconArrowForwardUp size={20} /> Redo
        </button>
      </div>

      <main className="builder-main">
        <EditorGrid
          draft={draft}
          numbering={numbering}
          selection={selection}
          activeSlot={activeSlot}
          preview={activeBrowse?.fills[activeBrowse.at]?.letters ?? null}
          onCellClick={handleCellClick}
        />
        <div className="builder-side">
          <div className="builder-tabs" role="tablist" aria-label="Side panel">
            {(["fill", "clues"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={side === tab}
                className="plain-button builder-tab"
                onClick={() => setSide(tab)}
              >
                {tab === "clues" ? "Clues" : "Fill"}
                {tab === "fill" && words.pending.size > 0 && " •"}
              </button>
            ))}
          </div>
          {side === "clues" ? (
            <CluePanel
              draft={draft}
              numbering={numbering}
              activeSlot={activeSlot}
              crossingSlot={crossingSlot}
              onSelectSlot={selectSlot}
              onClueChange={(key, text) =>
                editInPlace((d) => ({
                  ...d,
                  clues: { ...d.clues, [key]: text },
                }))
              }
              onExplanationChange={(explanation) =>
                editInPlace((d) => ({ ...d, explanation }))
              }
            />
          ) : (
            <FillPanel
              draft={draft}
              numbering={numbering}
              activeSlot={activeSlot}
              words={words}
              pastClues={pastClues.clues}
              autofilling={autofilling}
              autofillMessage={autofillMessage}
              onAutofill={runAutofill}
              browse={
                activeBrowse && {
                  count: activeBrowse.fills.length,
                  at: activeBrowse.at,
                  finding: activeBrowse.finding,
                  complete: activeBrowse.complete,
                  message: activeBrowse.message,
                  fill: activeBrowse.fills[activeBrowse.at] ?? null,
                }
              }
              onBrowse={startBrowse}
              onBrowseMove={(step) =>
                activeBrowse && browseTo(activeBrowse, activeBrowse.at + step)
              }
              onBrowseUse={useBrowsedFill}
              onBrowseClose={() => setBrowse(null)}
              onFillSlot={fillSlot}
              onUseClue={(slot, clue) =>
                editInPlace((d) => ({
                  ...d,
                  clues: { ...d.clues, [slot.key]: clue },
                }))
              }
              onSelectSlot={selectSlot}
              onOpenWordList={() => setDialog("words")}
            />
          )}
        </div>
      </main>

      <section className="builder-issues" aria-label="Checks">
        <h2 className={classNames({ ready: errors.length === 0 })}>
          {errors.length === 0
            ? editor
              ? "Ready to publish"
              : "Ready"
            : `${errors.length} thing${errors.length === 1 ? "" : "s"} to fix`}
        </h2>
        <ul>
          {issues.map((issue, i) => {
            const slot = issue.slotKey
              ? [...numbering.across, ...numbering.down].find(
                  (s) => s.key === issue.slotKey,
                )
              : undefined;
            return (
              <li key={i} className={`issue-${issue.level}`}>
                {slot ? (
                  <button
                    type="button"
                    className="plain-button link-button"
                    onClick={() => selectSlot(slot)}
                  >
                    {issue.message}
                  </button>
                ) : (
                  issue.message
                )}
              </li>
            );
          })}
        </ul>
        <p className="builder-help">
          Type to fill. <kbd>.</kbd> or <kbd>Space</kbd> toggles a block,{" "}
          <kbd>Enter</kbd> switches direction, arrows move.{" "}
          {editor
            ? "Drafts are kept in this browser until you Save."
            : "Drafts are kept in this browser; Export saves the puzzle as an ipuz file."}
        </p>
      </section>

      {dialog === "new" && (
        <NewDialog
          date={newFor}
          onCreate={(width, height) =>
            openDraft({ ...blankDraft(width, height), title: newFor ?? "" })
          }
          onHide={() => {
            setDialog(null);
            setNewFor(undefined);
          }}
        />
      )}
      {dialog === "open" && (
        <OpenDialog
          currentId={draft.id}
          onOpen={openDraft}
          onOpenDate={editor ? openFromServer : undefined}
          onHide={() => setDialog(null)}
        />
      )}
      {dialog === "schedule" && editor && (
        <ScheduleDialog
          api={api}
          schedule={schedule}
          error={scheduleError}
          onOpenDate={async (date) => {
            const error = await openFromServer(date);
            if (error) setScheduleError(error);
          }}
          onNewForDate={(date) => {
            setNewFor(date);
            setDialog("new");
          }}
          onHide={() => setDialog(null)}
        />
      )}
      {dialog === "save" && api && savePlan && (
        <SaveDialog
          api={api}
          draft={draft}
          plan={savePlan}
          onSaved={(source) => {
            editInPlace((d) => ({ ...d, source }));
            setDialog(null);
            setNotice(
              source.status === "published"
                ? `The live puzzle for ${humanDate(source.date)} is updated.`
                : `Queued for ${humanDate(source.date)}.`,
            );
            loadSchedule();
            pastClues.reload();
          }}
          onHide={() => setDialog(null)}
        />
      )}
      {dialog === "words" && (
        <WordListDialog
          api={api}
          words={words}
          onHide={() => setDialog(null)}
        />
      )}
    </div>
  );
}
