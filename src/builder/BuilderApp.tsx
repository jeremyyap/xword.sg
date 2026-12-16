import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCircle,
  IconDownload,
  IconEraser,
  IconFilePlus,
  IconFolderOpen,
  IconPlayerPlay,
  IconSquareFilled,
} from "@tabler/icons-react";
import classNames from "classnames";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
} from "react";
import App from "../App";
import type { CellSelection } from "../CrosswordData";
import CluePanel from "./CluePanel";
import { loadCurrentDraft, saveDraft } from "./drafts";
import EditorGrid from "./EditorGrid";
import {
  checkDraft,
  type Direction,
  type Draft,
  newDraft,
  numberGrid,
  type Slot,
  slotAt,
  toggleBlock,
  toIpuz,
  updateCell,
} from "./model";
import NewDialog from "./NewDialog";
import OpenDialog from "./OpenDialog";

const HISTORY_LIMIT = 200;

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

export default function BuilderApp() {
  const [history, setHistory] = useState<History>(() =>
    startHistory(loadCurrentDraft() ?? newDraft(5, 5)),
  );
  const draft = history.present;
  const [selection, setSelection] = useState<CellSelection>({
    row: 0,
    col: 0,
    horizontal: true,
  });
  const [dialog, setDialog] = useState<"new" | "open" | null>(null);
  const [isPreview, setIsPreview] = useState(false);

  const numbering = useMemo(() => numberGrid(draft.cells), [draft.cells]);
  const issues = useMemo(() => checkDraft(draft), [draft]);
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
  }, []);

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
        <div className="header-title builder-title">
          xword<span>sg</span> <small>builder</small>
        </div>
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
          onCellClick={handleCellClick}
        />
        <CluePanel
          draft={draft}
          numbering={numbering}
          activeSlot={activeSlot}
          crossingSlot={crossingSlot}
          onSelectSlot={selectSlot}
          onClueChange={(key, text) =>
            editInPlace((d) => ({ ...d, clues: { ...d.clues, [key]: text } }))
          }
        />
      </main>

      <section className="builder-issues" aria-label="Checks">
        <h2 className={classNames({ ready: errors.length === 0 })}>
          {errors.length === 0
            ? "Ready to publish"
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
          <kbd>Enter</kbd> switches direction, arrows move. Drafts are saved in
          this browser.
        </p>
      </section>

      {dialog === "new" && (
        <NewDialog
          onCreate={(width, height) => openDraft(newDraft(width, height))}
          onHide={() => setDialog(null)}
        />
      )}
      {dialog === "open" && (
        <OpenDialog
          currentId={draft.id}
          onOpen={openDraft}
          onHide={() => setDialog(null)}
        />
      )}
    </div>
  );
}
