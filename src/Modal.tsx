import { useEffect, useRef, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  onHide: () => void;
};

// A native modal dialog: it traps focus and closes on Esc, but not on a tap
// outside it.
export default function Modal({ children, onHide }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
    // Focus the dialog rather than its first button, which would otherwise
    // show a focus ring on the close button every time.
    dialog.current?.focus();
  }, []);

  return (
    <dialog ref={dialog} className="modal" tabIndex={-1} onClose={onHide}>
      <button
        type="button"
        className="plain-button close-button"
        aria-label="Close"
        onClick={() => dialog.current?.close()}
      >
        &times;
      </button>
      {children}
    </dialog>
  );
}
