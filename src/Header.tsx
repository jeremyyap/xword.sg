import {
  IconCalendarEvent,
  IconInfoSquare,
  IconMenu2,
  IconSquare,
  IconSquareCheckFilled,
} from "@tabler/icons-react";
import { useState } from "react";
import Sidebar from "./Sidebar";

type Props = {
  isAutoCheckEnabled: boolean;
  openDatepicker: () => void;
  openInfo: () => void;
  toggleAutoCheck: () => void;
};

export default function Header({
  isAutoCheckEnabled,
  openDatepicker,
  openInfo,
  toggleAutoCheck,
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
          className="plain-button"
          aria-label="Menu"
          aria-expanded={isSidebarOpen}
          onClick={toggleIsSidebarOpen}
          style={{ visibility: isSidebarOpen ? "hidden" : "visible" }}
        >
          <IconMenu2 size={40} />
        </button>
        <button
          type="button"
          className="plain-button button"
          aria-pressed={isAutoCheckEnabled}
          onClick={toggleAutoCheck}
        >
          <CheckIcon size={32} />
          <span>Auto-check</span>
        </button>
        <button
          type="button"
          className="plain-button"
          aria-label="Archives"
          onClick={openDatepicker}
        >
          <IconCalendarEvent size={32} />
        </button>
        <button
          type="button"
          className="plain-button"
          aria-label="Puzzle info"
          onClick={openInfo}
        >
          <IconInfoSquare size={32} />
        </button>
      </div>
      <Sidebar
        isSidebarOpen={isSidebarOpen}
        handleClose={toggleIsSidebarOpen}
      />
    </>
  );
}
