import classNames from "classnames";
import {
  clueWords,
  enumeration,
  type Clue,
} from "../../lambda_cryptic/clue.mjs";

type Props = {
  clue: Clue;
  showDefinition: boolean;
  showIndicators: boolean;
};

// The clue, with the words that a hint has revealed marked. Neighbouring
// words with the same marks share one highlight, but two definitions side by
// side get one each.
export default function ClueText({
  clue,
  showDefinition,
  showIndicators,
}: Props) {
  const runs: { text: string; definition: 0 | 1 | 2; indicator: boolean }[] =
    [];
  clueWords(clue.clue).forEach((word, i) => {
    const definition =
      showDefinition && clue.definition.includes(i)
        ? 1
        : showIndicators && clue.secondDefinition.includes(i)
          ? 2
          : 0;
    const indicator = showIndicators && clue.indicators.includes(i);
    const last = runs.at(-1);
    if (last?.definition === definition && last.indicator === indicator) {
      last.text += ` ${word}`;
    } else {
      runs.push({ text: word, definition, indicator });
    }
  });

  return (
    <p className="clue">
      {runs.map(({ text, definition, indicator }, i) => (
        <span key={i}>
          {definition || indicator ? (
            <mark
              className={classNames({ definition: definition > 0, indicator })}
            >
              {text}
            </mark>
          ) : (
            text
          )}{" "}
        </span>
      ))}
      <span className="enumeration">({enumeration(clue.answer)})</span>
    </p>
  );
}
