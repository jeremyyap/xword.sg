export type Clue = {
  // yyyy-MM-dd. It goes live at 8am in Singapore that day.
  date: string;
  clue: string;
  // Capitals, with any spaces and hyphens.
  answer: string;
  // Positions of each definition's words in the clue, in order. Most clues
  // have one definition, which is every word in an &lit clue. A double or
  // triple definition has more, shown with the indicators hint.
  definitions: number[][];
  // The same for the indicators, which can be inside the definition (&lit).
  // Empty when there are none.
  indicators: number[];
  // Shown with the indicators hint. May be empty.
  indicatorNote: string;
  // Shown once solved.
  explanation: string;
};

export const MAX_ANSWER_LETTERS: number;
export const MAX_DEFINITIONS: number;
export function clueWords(text: string): string[];
export function enumeration(answer: string): string;
export function answerLetters(answer: string): string;
export function validateClue(clue: unknown, date: string): string[];
