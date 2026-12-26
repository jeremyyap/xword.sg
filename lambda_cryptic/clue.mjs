// What a clue is, and the checks it must pass before it's saved. Shared by
// the API, the publisher, the editor and the player.

export const MAX_ANSWER_LETTERS = 15;
export const MAX_DEFINITIONS = 3;
const MAX_TEXT = 500;

// The words of a clue. Marks (definition, indicators) are positions in this.
export const clueWords = (text) => text.split(/\s+/).filter(Boolean);

// "ICE KACANG" -> "3,6"; "T-SHIRT" -> "1-5".
export const enumeration = (answer) =>
  answer.replace(/[A-Z]+/g, (word) => word.length).replaceAll(" ", ",");

export const answerLetters = (answer) => answer.replace(/[^A-Z]/g, "");

const isText = (value) => typeof value === "string";

// Returns a list of problems; empty when the clue can be published.
export function validateClue(clue, date) {
  if (typeof clue !== "object" || clue === null || Array.isArray(clue)) {
    return ["The clue isn't a JSON object."];
  }
  const errors = [];
  if (clue.date !== date) {
    errors.push(`The clue's date should be ${date}.`);
  }

  const words = isText(clue.clue) ? clueWords(clue.clue) : [];
  if (words.length === 0) {
    errors.push("Write the clue.");
  } else if (clue.clue.length > MAX_TEXT) {
    errors.push("The clue is too long.");
  }

  if (!isText(clue.answer) || clue.answer === "") {
    errors.push("Write the answer.");
  } else if (!/^[A-Z]+([ -][A-Z]+)*$/.test(clue.answer)) {
    errors.push("The answer can only have letters, spaces and hyphens.");
  } else if (answerLetters(clue.answer).length > MAX_ANSWER_LETTERS) {
    errors.push(`The answer is longer than ${MAX_ANSWER_LETTERS} letters.`);
  }

  const marksOk = (marks) =>
    Array.isArray(marks) &&
    marks.every(
      (mark, i) =>
        Number.isInteger(mark) &&
        mark >= 0 &&
        mark < words.length &&
        (i === 0 || mark > marks[i - 1]),
    );
  const { definitions, indicators } = clue;
  if (
    !Array.isArray(definitions) ||
    definitions.length < 1 ||
    definitions.length > MAX_DEFINITIONS
  ) {
    errors.push(`A clue has 1 to ${MAX_DEFINITIONS} definitions.`);
  } else if (![...definitions, indicators].every(marksOk)) {
    errors.push("The marked words don't match the clue.");
  } else {
    if (words.length > 0 && definitions.some((marks) => marks.length === 0)) {
      errors.push(
        definitions.length === 1
          ? "Mark the definition."
          : "Mark every definition, or remove the empty one.",
      );
    }
    if (new Set(definitions.flat()).size < definitions.flat().length) {
      errors.push("A word can't be in two definitions.");
    }
    if (definitions.length > 1 && indicators.length > 0) {
      errors.push("A double or triple definition has no indicators.");
    }
  }

  // Optional: shown with the indicators hint.
  if (!isText(clue.indicatorNote) || clue.indicatorNote.length > MAX_TEXT) {
    errors.push("The indicator note is missing or too long.");
  }
  if (!isText(clue.explanation) || clue.explanation.trim() === "") {
    errors.push("Write the explanation.");
  } else if (clue.explanation.length > MAX_TEXT) {
    errors.push("The explanation is too long.");
  }
  return errors;
}
