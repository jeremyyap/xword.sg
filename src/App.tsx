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
} from "./gridUtils";
import useCrosswordData from "./useCrosswordData";
import useKeydownListener from "./useKeydownListener";
import Keyboard from "react-simple-keyboard";
import "react-simple-keyboard/build/css/index.css";
import useMediaQuery from "./useMediaQuery";
import Modal from "./Modal";
import Header from "./Header";
import type { CheckScope, RevealScope } from "./CheckMenu";
import DatePicker from "react-datepicker";

import "react-datepicker/dist/react-datepicker.css";
import {
  emptyGrid,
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
  puzzleDate?: Date;
  setPuzzleDate?: (date: Date) => void;
  // The builder's preview: play the draft without saving progress,
  // syncing or browsing the archives.
  preview?: { onExit: () => void };
};

const MIN_DATE = new Date(2025, 6, 7);
const MAX_DATE = new Date();

export default function App({
  ipuzData,
  puzzleDate,
  setPuzzleDate,
  preview,
}: Props) {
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
  const [revealedGrid, setRevealedGrid] = useState(
    () => savedProgress?.revealedGrid ?? emptyGrid(height, width),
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
  const [checkedGrid, setCheckedGrid] = useState(() =>
    emptyGrid(height, width),
  );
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
        revealedGrid,
        usedHints,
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

  useEffect(() => {
    if (isDirty && !preview) {
      saveLocal(title, {
        inputGrid,
        seconds: stopwatch.getSeconds(),
        revealedGrid,
        usedHints,
      });
    }
  }, [title, inputGrid, revealedGrid, usedHints, isDirty, preview, stopwatch]);

  // A newer copy from the server replaces the local one.
  const replaceProgress = useCallback(
    ({ inputGrid, seconds, revealedGrid, usedHints }: Progress) => {
      // A finished solve keeps its time. Otherwise carry on from the longer
      // one, as this device may have been counting for a while.
      const newSeconds = checkGrid(inputGrid, solutionGrid)
        ? seconds
        : Math.max(seconds ?? 0, stopwatch.getSeconds() ?? 0);
      stopwatch.set(newSeconds);
      setInputGrid(inputGrid);
      setRevealedGrid(revealedGrid);
      setUsedHints(usedHints);
      saveLocal(title, {
        inputGrid,
        seconds: newSeconds,
        revealedGrid,
        usedHints,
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
    revealedGrid,
    usedHints,
    getSeconds: stopwatch.getSeconds,
    replaceProgress,
    hasEdited: isDirty,
    completed,
    enabled: !preview,
  });

  const handleInput = useCallback(
    (input: string, cell: CellSelection) => {
      if (completed) {
        return;
      }

      setInputGrid((inputGrid) => {
        const { row, col } = cell;
        const newInputGrid = [...inputGrid];
        newInputGrid[row] = [...newInputGrid[row]];
        newInputGrid[row][col] = input;
        return newInputGrid;
      });
      setIsDirty(true);
    },
    [completed],
  );

  const handleKeyboardPress = useCallback(
    (button: string) => {
      if (button === "{bksp}") {
        const currentCellValue = inputGrid[selection.row][selection.col];
        if (currentCellValue === "") {
          handleInput("", getPreviousCell(puzzleGrid, selection));
          setSelection(getPreviousCell(puzzleGrid, selection));
        } else {
          handleInput("", selection);
        }
      } else {
        handleInput(button, selection);
        setSelection((selection) => getNextCell(puzzleGrid, selection));
      }
    },
    [handleInput, selection, inputGrid, puzzleGrid],
  );

  useKeydownListener(
    handleInput,
    inputGrid,
    puzzleGrid,
    selection,
    setSelection,
  );

  // Hints after the solve don't count.
  const recordHint = () => {
    if (!completed) {
      setUsedHints(true);
      setIsDirty(true);
    }
  };

  const toggleAutoCheck = () => {
    if (!isAutoCheckEnabled) {
      recordHint();
    }
    setIsAutoCheckEnabled(!isAutoCheckEnabled);
  };

  const handleCheck = (scope: CheckScope) => {
    recordHint();
    const newCheckedGrid = checkedGrid.map((row) => [...row]);
    for (const { row, col } of getScopeCells(crosswordData, selection, scope)) {
      newCheckedGrid[row][col] = inputGrid[row][col];
    }
    setCheckedGrid(newCheckedGrid);
  };

  // Letters the player already had right aren't marked as revealed.
  const handleReveal = (scope: RevealScope) => {
    recordHint();
    const cells = getScopeCells(crosswordData, selection, scope).filter(
      ({ row, col }) => inputGrid[row][col] !== solutionGrid[row][col],
    );
    const newInputGrid = inputGrid.map((row) => [...row]);
    const newRevealedGrid = revealedGrid.map((row) => [...row]);
    for (const { row, col } of cells) {
      newInputGrid[row][col] = solutionGrid[row][col];
      newRevealedGrid[row][col] = solutionGrid[row][col];
    }
    setInputGrid(newInputGrid);
    setRevealedGrid(newRevealedGrid);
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
          isAutoCheckEnabled={isAutoCheckEnabled}
          checkedGrid={checkedGrid}
          revealedGrid={revealedGrid}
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
            New puzzles are published at 10AM every day.
          </p>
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
      {isDatepickerOpen && puzzleDate && setPuzzleDate && (
        <Modal onHide={() => setIsDatepickerOpen(false)}>
          <h3>Archives</h3>
          <DatePicker
            selected={puzzleDate}
            onChange={(date: Date | null) => date && setPuzzleDate(date)}
            inline
            minDate={MIN_DATE}
            maxDate={MAX_DATE}
          />
          <button
            type="button"
            className="plain-button back-to-latest"
            onClick={() => setPuzzleDate(new Date())}
          >
            Back to latest
          </button>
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
