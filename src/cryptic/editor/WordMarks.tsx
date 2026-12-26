type Props = {
  label: string;
  words: string[];
  marks: number[];
  colour: "yellow" | "blue";
  onChange: (marks: number[]) => void;
};

// The clue's words as buttons, to mark the ones that a hint reveals.
export default function WordMarks({
  label,
  words,
  marks,
  colour,
  onChange,
}: Props) {
  const toggle = (i: number) =>
    onChange(
      marks.includes(i)
        ? marks.filter((mark) => mark !== i)
        : [...marks, i].sort((a, b) => a - b),
    );

  return (
    <div className="field" role="group" aria-label={label}>
      <span className="field-label">{label}</span>
      <div className={`word-marks ${colour}`}>
        {words.map((word, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={marks.includes(i)}
            onClick={() => toggle(i)}
          >
            {word}
          </button>
        ))}
        {words.length === 0 && (
          <span className="quiet">Write the clue first.</span>
        )}
      </div>
    </div>
  );
}
