import {
  IconCalendarEvent,
  IconInfoSquare,
  IconMenu2,
  IconPencil,
} from "@tabler/icons-react";
import classnames from "classnames";
import { useState } from "react";
import CheckMenu, { type CheckScope, type RevealScope } from "./CheckMenu";
import Sidebar from "./Sidebar";
import SolveTimer from "./SolveTimer";
import type { Stopwatch } from "./stopwatch";

type Props = {
  stopwatch: Stopwatch;
  isAutoCheckEnabled: boolean;
  openDatepicker: () => void;
  openInfo: () => void;
  toggleAutoCheck: () => void;
  onCheck: (scope: CheckScope) => void;
  onReveal: (scope: RevealScope) => void;
  // Set in the builder's preview, in place of the archives.
  onExitPreview?: () => void;
};

export default function Header({
  stopwatch,
  isAutoCheckEnabled,
  openDatepicker,
  openInfo,
  toggleAutoCheck,
  onCheck,
  onReveal,
  onExitPreview,
}: Props) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const toggleIsSidebarOpen = () =>
    setIsSidebarOpen((isSidebarOpen) => !isSidebarOpen);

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
        <CheckMenu
          isAutoCheckEnabled={isAutoCheckEnabled}
          toggleAutoCheck={toggleAutoCheck}
          onCheck={onCheck}
          onReveal={onReveal}
        />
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
      {/* Dims the page. Keyboards have the menu's close button instead. */}
      <div
        className={classnames({
          "sidebar-backdrop": true,
          open: isSidebarOpen,
        })}
        aria-hidden="true"
        onClick={() => setIsSidebarOpen(false)}
      />
      <Sidebar
        isSidebarOpen={isSidebarOpen}
        handleClose={toggleIsSidebarOpen}
      />
    </>
  );
}
