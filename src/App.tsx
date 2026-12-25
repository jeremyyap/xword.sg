import ClueLists from "./ClueLists";
import CrosswordGrid from "./CrosswordGrid";
import { getReferencedClues } from "./clueReferences";
import { SITE_URL } from "./config";
import { useState, useCallback, useEffect, useMemo } from "react";
import type { CellSelection, IpuzData } from "./CrosswordData";
import {
  getInitialActiveState,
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
import DatePicker from "react-datepicker";

import "react-datepicker/dist/react-datepicker.css";
import { loadLocal, saveLocal } from "./localProgress";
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

  const getInitialState = (height: number, width: number) =>
    Array.from(
      {
        length: height,
      },
      () => new Array(width).fill(""),
    );

  const [inputGrid, setInputGrid] = useState(
    () =>
      (preview ? null : loadLocal(title, height, width)) ??
      getInitialState(height, width),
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

  // isDirty: the player has changed the grid in this session.
  const completed = useMemo(
    () => checkGrid(inputGrid, solutionGrid),
    [inputGrid, solutionGrid],
  );
  // Congratulate only when the solve happens in this session.
  const isCompleteModalOpen = completed && isDirty && !isCompleteModalDismissed;

  useEffect(() => {
    if (isDirty && !preview) {
      saveLocal(title, inputGrid);
    }
  }, [title, inputGrid, isDirty, preview]);

  // A newer copy from the server replaces the local one.
  const replaceInputGrid = useCallback(
    (grid: string[][]) => {
      setInputGrid(grid);
      saveLocal(title, grid);
    },
    [title],
  );

  // Phones and tablets get an on-screen keyboard: there's no text field to
  // bring up the system one.
  const hasTouchScreen = useMediaQuery("(pointer: coarse)");

  const syncStatus = useServerSync({
    date: title,
    height,
    width,
    inputGrid,
    setInputGrid: replaceInputGrid,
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

  const toggleAutoCheck = useCallback(
    () => setIsAutoCheckEnabled((enabled) => !enabled),
    [],
  );

  const onShare = useCallback(async () => {
    const url = `${SITE_URL}/?t=${ipuzData.title}`;
    const shareData = {
      title: `XWord for ${ipuzData.title}`,
      text: "Check out this XWord puzzle!",
      url,
    };
    if (navigator.share && navigator.canShare(shareData)) {
      await navigator.share(shareData);
    } else {
      await navigator.clipboard
        .writeText(url)
        .then(() => alert("Link copied to clipboard"));
    }
  }, [ipuzData]);

  return (
    <>
      <main className="board">
        <Header
          isAutoCheckEnabled={isAutoCheckEnabled}
          openDatepicker={() => setIsDatepickerOpen(true)}
          onExitPreview={preview?.onExit}
          openInfo={() => setIsInfoOpen(true)}
          toggleAutoCheck={toggleAutoCheck}
        />
        <CrosswordGrid
          data={crosswordData}
          inputGrid={inputGrid}
          selection={selection}
          setSelection={setSelection}
          references={references}
          isAutoCheckEnabled={isAutoCheckEnabled}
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
          <p>Congratulations! New puzzles are published at 10AM every day.</p>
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
