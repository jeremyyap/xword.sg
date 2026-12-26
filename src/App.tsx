import ClueLists from "./ClueLists";
import CrosswordGrid from "./CrosswordGrid";
import { getReferencedClues } from "./clueReferences";
import { SITE_URL } from "./config";
import {
  useState,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
} from "react";
import type { CellSelection, IpuzData } from "./CrosswordData";
import {
  getInitialActiveState,
  getScopeCells,
  checkGrid,
  getNextCell,
  getPreviousCell,
  isConfirmed,
} from "./gridUtils";
import useCrosswordData from "./useCrosswordData";
import useKeydownListener from "./useKeydownListener";
import Keyboard from "react-simple-keyboard";
import "react-simple-keyboard/build/css/index.css";
import useMediaQuery from "./useMediaQuery";
import Modal from "./Modal";
import Feedback from "./Feedback";
import Header from "./Header";
import type { CheckScope, RevealScope } from "./CheckMenu";
import Archive from "./Archive";
import {
  emptyGrid,
  type Grid,
  loadLocal,
  type Progress,
  saveLocal,
  saveLocalTime,
} from "./localProgress";
import SolveTimer from "./SolveTimer";
import { formatTime, Stopwatch } from "./stopwatch";
import useServerSync from "./useServerSync";

type Props = {
  ipuzData: IpuzData;
  setPuzzleDate?: (date: Date) => void;
  // The builder's preview: play the draft without saving progress,
  // syncing or browsing the archives.
  preview?: { onExit: () => void };
};

export default function App({ ipuzData, setPuzzleDate, preview }: Props) {
  const crosswordData = useCrosswordData(ipuzData);
  const {
    title,
    dimensions: { height, width },
    puzzle: puzzleGrid,
    solution: solutionGrid,
  } = crosswordData;

  const [savedProgress] = useState(() =>
    preview ? null : loadLocal(title, height, width),
  );
  const [inputGrid, setInputGrid] = useState(
    () => savedProgress?.inputGrid ?? emptyGrid(height, width),
  );
  // The letters covered by past checks and reveals. Right ones are locked, and
  // wrong ones are marked until changed.
  const [checkedGrid, setCheckedGrid] = useState(
    () => savedProgress?.checkedGrid ?? emptyGrid(height, width),
  );
  const [usedHints, setUsedHints] = useState(savedProgress?.usedHints ?? false);
  const hintsText = usedHints ? "" : " with no hints";
  // Puzzles left unfinished before solves were timed start from 0.
  const [stopwatch] = useState(
    () =>
      new Stopwatch(
        savedProgress?.seconds ??
          (checkGrid(inputGrid, solutionGrid) ? null : 0),
      ),
  );
  const [selection, setSelection] = useState(getInitialActiveState(puzzleGrid));
  const references = useMemo(
    () => getReferencedClues(crosswordData, selection),
    [crosswordData, selection],
  );
  const [isCompleteModalDismissed, setIsCompleteModalDismissed] =
    useState(false);
  const [isAutoCheckEnabled, setIsAutoCheckEnabled] = useState(false);
  const [isDatepickerOpen, setIsDatepickerOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  // isDirty: the player has changed the grid or used a hint in this session.
  const completed = useMemo(
    () => checkGrid(inputGrid, solutionGrid),
    [inputGrid, solutionGrid],
  );
  // Congratulate only when the solve happens in this session.
  const isCompleteModalOpen = completed && isDirty && !isCompleteModalDismissed;

  const saveTime = useEffectEvent(() => {
    if (!preview) {
      saveLocalTime(title, {
        inputGrid,
        seconds: stopwatch.getSeconds(),
        checkedGrid,
        usedHints,
        solved: completed,
      });
    }
  });

  // Time the solve while the page is on screen. The time is saved on every
  // pause, so reloading doesn't reset it.
  useEffect(() => {
    if (completed) {
      return;
    }
    const pause = () => {
      stopwatch.stop();
      saveTime();
    };
    const update = () =>
      document.visibilityState === "visible" ? stopwatch.start() : pause();
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pagehide", pause);
      window.removeEventListener("pageshow", update);
      pause();
    };
  }, [completed, stopwatch]);

  // A solved puzzle is saved again when opened, as saves from before the
  // archive showed progress don't say that it's solved.
  useEffect(() => {
    if ((isDirty || completed) && !preview) {
      saveLocal(title, {
        inputGrid,
        seconds: stopwatch.getSeconds(),
        checkedGrid,
        usedHints,
        solved: completed,
      });
    }
  }, [
    title,
    inputGrid,
    checkedGrid,
    usedHints,
    completed,
    isDirty,
    preview,
    stopwatch,
  ]);

  // A newer copy from the server replaces the local one.
  const replaceProgress = useCallback(
    ({ inputGrid, seconds, checkedGrid, usedHints }: Progress) => {
      // A finished solve keeps its time. Otherwise carry on from the longer
      // one, as this device may have been counting for a while.
      const solved = checkGrid(inputGrid, solutionGrid);
      const newSeconds = solved
        ? seconds
        : Math.max(seconds ?? 0, stopwatch.getSeconds() ?? 0);
      stopwatch.set(newSeconds);
      setInputGrid(inputGrid);
      setCheckedGrid(checkedGrid);
      setUsedHints(usedHints);
      saveLocal(title, {
        inputGrid,
        seconds: newSeconds,
        checkedGrid,
        usedHints,
        solved,
      });
    },
    [title, solutionGrid, stopwatch],
  );

  // Phones and tablets get an on-screen keyboard: there's no text field to
  // bring up the system one.
  const hasTouchScreen = useMediaQuery("(pointer: coarse)");

  const syncStatus = useServerSync({
    date: title,
    height,
    width,
    inputGrid,
    checkedGrid,
    usedHints,
    getSeconds: stopwatch.getSeconds,
    replaceProgress,
    hasEdited: isDirty,
    completed,
    enabled: !preview,
  });

  const isLocked = useCallback(
    ({ row, col }: CellSelection) =>
      isConfirmed(
        inputGrid[row][col],
        checkedGrid[row][col],
        solutionGrid[row][col],
      ),
    [inputGrid, checkedGrid, solutionGrid],
  );

  const handleInput = useCallback(
    (input: string, cell: CellSelection) => {
      if (completed || isLocked(cell)) {
        return;
      }

      const { row, col } = cell;
      setInputGrid((inputGrid) => {
        const newInputGrid = [...inputGrid];
        newInputGrid[row] = [...newInputGrid[row]];
        newInputGrid[row][col] = input;
        return newInputGrid;
      });
      if (isAutoCheckEnabled && input !== "") {
        setCheckedGrid((checkedGrid) => {
          const newCheckedGrid = [...checkedGrid];
          newCheckedGrid[row] = [...newCheckedGrid[row]];
          newCheckedGrid[row][col] = input;
          return newCheckedGrid;
        });
      }
      setIsDirty(true);
    },
    [completed, isLocked, isAutoCheckEnabled],
  );

  // Clears the selected cell or, if there's nothing to clear, the one before.
  const handleBackspace = useCallback(() => {
    if (inputGrid[selection.row][selection.col] === "" || isLocked(selection)) {
      const previous = getPreviousCell(puzzleGrid, selection);
      handleInput("", previous);
      setSelection(previous);
    } else {
      handleInput("", selection);
    }
  }, [handleInput, isLocked, inputGrid, puzzleGrid, selection]);

  const handleKeyboardPress = useCallback(
    (button: string) => {
      if (button === "{bksp}") {
        handleBackspace();
      } else {
        handleInput(button, selection);
        setSelection((selection) => getNextCell(puzzleGrid, selection));
      }
    },
    [handleInput, handleBackspace, selection, puzzleGrid],
  );

  useKeydownListener(
    handleInput,
    handleBackspace,
    puzzleGrid,
    selection,
    setSelection,
  );

  // Hints after the solve don't count.
  const checkCells = (
    cells: ReturnType<typeof getScopeCells>,
    inputGrid: Grid,
  ) => {
    if (completed) {
      return;
    }
    const newCheckedGrid = checkedGrid.map((row) => [...row]);
    for (const { row, col } of cells) {
      newCheckedGrid[row][col] = inputGrid[row][col];
    }
    setCheckedGrid(newCheckedGrid);
    setUsedHints(true);
    setIsDirty(true);
  };

  const handleCheck = (scope: CheckScope) =>
    checkCells(getScopeCells(crosswordData, selection, scope), inputGrid);

  const handleReveal = (scope: RevealScope) => {
    const cells = getScopeCells(crosswordData, selection, scope);
    const newInputGrid = inputGrid.map((row) => [...row]);
    for (const { row, col } of cells) {
      newInputGrid[row][col] = solutionGrid[row][col];
    }
    setInputGrid(newInputGrid);
    checkCells(cells, newInputGrid);
  };

  // Turning it on checks the letters so far, and handleInput the later ones.
  const toggleAutoCheck = () => {
    if (!isAutoCheckEnabled) {
      handleCheck("puzzle");
    }
    setIsAutoCheckEnabled(!isAutoCheckEnabled);
  };

  const onShare = useCallback(async () => {
    const url = `${SITE_URL}/?t=${ipuzData.title}`;
    const seconds = stopwatch.getSeconds();
    const text =
      seconds === null
        ? "Check out this XWord puzzle!"
        : `I solved this XWord puzzle in ${formatTime(seconds)}${hintsText}.`;
    const shareData = {
      title: `XWord for ${ipuzData.title}`,
      text,
      url,
    };
    if (navigator.share && navigator.canShare(shareData)) {
      await navigator.share(shareData);
    } else {
      await navigator.clipboard
        .writeText(`${text}\n${url}`)
        .then(() => alert("Copied to clipboard"));
    }
  }, [ipuzData, stopwatch, hintsText]);

  const explanation = ipuzData.explanation?.trim();
  const didYouKnow = explanation && (
    <p className="did-you-know">
      <strong>Did you know?</strong> {explanation}
    </p>
  );

  return (
    <>
      <main className="board">
        <Header
          stopwatch={stopwatch}
          isAutoCheckEnabled={isAutoCheckEnabled}
          openDatepicker={() => setIsDatepickerOpen(true)}
          onExitPreview={preview?.onExit}
          openInfo={() => setIsInfoOpen(true)}
          toggleAutoCheck={toggleAutoCheck}
          onCheck={handleCheck}
          onReveal={handleReveal}
        />
        <CrosswordGrid
          data={crosswordData}
          inputGrid={inputGrid}
          selection={selection}
          setSelection={setSelection}
          references={references}
          checkedGrid={checkedGrid}
        />
        <ClueLists
          data={crosswordData}
          inputGrid={inputGrid}
          selection={selection}
          setSelection={setSelection}
          references={references}
        />
      </main>
      <p className="sync-status" aria-live="polite">
        {syncStatus === "syncing" && "Syncing..."}
        {syncStatus === "login-required" && "Log in again to sync"}
      </p>
      {hasTouchScreen && (
        <Keyboard
          layout={{
            default: [
              "Q W E R T Y U I O P",
              "A S D F G H J K L",
              "Z X C V B N M {bksp}",
            ],
          }}
          onKeyPress={handleKeyboardPress}
        />
      )}
      {isCompleteModalOpen && preview && (
        <Modal onHide={() => setIsCompleteModalDismissed(true)}>
          <p>Solved! This is a preview, so nothing was saved.</p>
          {didYouKnow}
          <p>
            <button
              type="button"
              className="plain-button link-button"
              onClick={preview.onExit}
            >
              Back to the editor
            </button>
          </p>
        </Modal>
      )}
      {isCompleteModalOpen && !preview && (
        <Modal onHide={() => setIsCompleteModalDismissed(true)}>
          <p>
            Congratulations!{" "}
            {stopwatch.getSeconds() !== null && (
              <>
                You solved it in <SolveTimer stopwatch={stopwatch} />
                {hintsText}.{" "}
              </>
            )}
            New puzzles are published at 8AM every day.
          </p>
          {didYouKnow}
          <Feedback
            date={title}
            solve={{ hints: usedHints, seconds: stopwatch.getSeconds() }}
          />
          <p>
            Join the{" "}
            <a href="https://t.me/xwordsg" target="_blank" rel="noreferrer">
              Xword SG Telegram channel
            </a>{" "}
            to receive notifications.
          </p>
          <p>
            <button
              type="button"
              className="plain-button link-button"
              onClick={onShare}
            >
              Share this puzzle
            </button>
          </p>
        </Modal>
      )}
      {isDatepickerOpen && setPuzzleDate && (
        <Modal onHide={() => setIsDatepickerOpen(false)}>
          <Archive currentDate={title} onSelect={setPuzzleDate} />
        </Modal>
      )}
      {isInfoOpen && (
        <Modal onHide={() => setIsInfoOpen(false)}>
          <h3>{ipuzData.title}</h3>
          <p>By {ipuzData.author}</p>
        </Modal>
      )}
    </>
  );
}
