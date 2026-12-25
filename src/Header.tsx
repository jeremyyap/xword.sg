import {
  IconCalendarEvent,
  IconInfoSquare,
  IconMenu2,
  IconPencil,
  IconSquare,
  IconSquareCheckFilled,
} from "@tabler/icons-react";
import { useState } from "react";
import Sidebar from "./Sidebar";
import SolveTimer from "./SolveTimer";
import type { Stopwatch } from "./stopwatch";

type Props = {
  stopwatch: Stopwatch;
  isAutoCheckEnabled: boolean;
  openDatepicker: () => void;
  openInfo: () => void;
  toggleAutoCheck: () => void;
  // Set in the builder's preview, in place of the archives.
  onExitPreview?: () => void;
};

export default function Header({
  stopwatch,
  isAutoCheckEnabled,
  openDatepicker,
  openInfo,
  toggleAutoCheck,
  onExitPreview,
}: Props) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const toggleIsSidebarOpen = () =>
    setIsSidebarOpen((isSidebarOpen) => !isSidebarOpen);
  const CheckIcon = isAutoCheckEnabled ? IconSquareCheckFilled : IconSquare;

  return (
    <>
      <div className="header">
        <button
          type="button"
          className="plain-button header-menu"
          aria-label="Menu"
          aria-expanded={isSidebarOpen}
          onClick={toggleIsSidebarOpen}
          style={{ visibility: isSidebarOpen ? "hidden" : "visible" }}
        >
          <IconMenu2 size={30} />
        </button>
        <div className="header-title">
          <div className="wordmark">
            Xword{"\u00a0"}
            <span>SG</span>
          </div>
          <div className="solve-timer" role="timer" aria-label="Solve time">
            <SolveTimer stopwatch={stopwatch} />
          </div>
        </div>
        <button
          type="button"
          className="plain-button header-autocheck"
          aria-pressed={isAutoCheckEnabled}
          onClick={toggleAutoCheck}
        >
          <CheckIcon size={24} />
          <span>Auto-check</span>
        </button>
        {onExitPreview ? (
          <button
            type="button"
            className="plain-button header-archives"
            aria-label="Back to the editor"
            title="Back to the editor"
            onClick={onExitPreview}
          >
            <IconPencil size={28} />
          </button>
        ) : (
          <button
            type="button"
            className="plain-button header-archives"
            aria-label="Archives"
            onClick={openDatepicker}
          >
            <IconCalendarEvent size={28} />
          </button>
        )}
        <button
          type="button"
          className="plain-button header-info"
          aria-label="Puzzle info"
          onClick={openInfo}
        >
          <IconInfoSquare size={28} />
        </button>
      </div>
      <Sidebar
        isSidebarOpen={isSidebarOpen}
        handleClose={toggleIsSidebarOpen}
      />
    </>
  );
}
