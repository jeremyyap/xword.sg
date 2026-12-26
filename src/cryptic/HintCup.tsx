type Props = {
  label: string;
  colour: "yellow" | "blue" | "red";
  used: boolean;
  pressed?: boolean;
  onClick: () => void;
};

// A hint, as a cup of kopi that's empty once it's been used.
export default function HintCup({
  label,
  colour,
  used,
  pressed,
  onClick,
}: Props) {
  return (
    <button
      type="button"
      className={`hint hint-${colour}`}
      disabled={used}
      aria-label={used ? `${label}, shown` : `Reveal ${label.toLowerCase()}`}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <svg width="62" height="48" viewBox="0 0 62 48" aria-hidden="true">
        <ellipse className="saucer" cx="28" cy="43" rx="25" ry="3.5" />
        <path className="handle" d="M46 14h5a8 8 0 0 1 0 17h-6" />
        <path
          className="cup"
          d="M8 7H48V24A15 15 0 0 1 33 39H23A15 15 0 0 1 8 24Z"
        />
        <path className="band" d="M8 17H48V24q0 2-.6 4.5H8.6Q8 26 8 24Z" />
        <ellipse className="rim" cx="28" cy="7" rx="20" ry="4" />
        {!used && (
          <ellipse className="kopi" cx="28" cy="7.5" rx="17" ry="2.8" />
        )}
      </svg>
      {label}
    </button>
  );
}
