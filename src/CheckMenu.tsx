import {
  IconChevronDown,
  IconListCheck,
  IconSquare,
  IconSquareCheckFilled,
} from "@tabler/icons-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

export type CheckScope = "letter" | "word" | "puzzle";
export type RevealScope = "letter" | "word";

type Props = {
  isAutoCheckEnabled: boolean;
  toggleAutoCheck: () => void;
  onCheck: (scope: CheckScope) => void;
  onReveal: (scope: RevealScope) => void;
};

const SCOPES: CheckScope[] = ["letter", "word", "puzzle"];
const REVEAL_SCOPES: RevealScope[] = ["letter", "word"];

export default function CheckMenu({
  isAutoCheckEnabled,
  toggleAutoCheck,
  onCheck,
  onReveal,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const AutoCheckIcon = isAutoCheckEnabled ? IconSquareCheckFilled : IconSquare;

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    menu.current?.querySelector("button")?.focus();
    const closeOutside = (e: PointerEvent) => {
      if (!container.current?.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
    trigger.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    // Keep keys pressed in the menu from also reaching the grid.
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      close();
      return;
    }
    const items = [...menu.current!.querySelectorAll("button")];
    const current = items.findIndex((item) => item === document.activeElement);
    const next = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: (Math.max(current, 0) + items.length - 1) % items.length,
      Home: 0,
      End: items.length - 1,
    }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      items[next].focus();
    }
  };

  return (
    <div ref={container} className="header-check">
      <button
        ref={trigger}
        type="button"
        className={`plain-button check-trigger${isAutoCheckEnabled ? " auto" : ""}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((isOpen) => !isOpen)}
      >
        {/* Shown in place of the label on the smallest phones. */}
        <IconListCheck size={24} className="check-icon" />
        <span>Check</span>
        <IconChevronDown size={18} className="check-arrow" />
      </button>
      {isOpen && (
        <div
          ref={menu}
          role="menu"
          aria-label="Check and reveal"
          className="check-menu"
          onKeyDown={handleKeyDown}
        >
          {SCOPES.map((scope) => (
            <button
              key={scope}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="plain-button"
              onClick={() => {
                onCheck(scope);
                close();
              }}
            >
              Check {scope}
            </button>
          ))}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={isAutoCheckEnabled}
            tabIndex={-1}
            className="plain-button"
            onClick={() => {
              toggleAutoCheck();
              close();
            }}
          >
            Auto-check
            <AutoCheckIcon size={22} />
          </button>
          <div role="separator" />
          {REVEAL_SCOPES.map((scope) => (
            <button
              key={scope}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="plain-button"
              onClick={() => {
                onReveal(scope);
                close();
              }}
            >
              Reveal {scope}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
