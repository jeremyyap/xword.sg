export type Clue = {
  // yyyy-MM-dd. It goes live at 8am in Singapore that day.
  date: string;
  clue: string;
  // Capitals, with any spaces and hyphens.
  answer: string;
  // Positions of the marked words in the clue, in order.
  definition: number[];
  // The other half of a double definition, shown with the indicators hint.
  // Empty for clues with wordplay.
  secondDefinition: number[];
  // Empty when the wordplay has no indicator.
  indicators: number[];
  // Shown with the indicators hint. May be empty.
  indicatorNote: string;
  // Shown once solved.
  explanation: string;
};

export const MAX_ANSWER_LETTERS: number;
export function clueWords(text: string): string[];
export function enumeration(answer: string): string;
export function answerLetters(answer: string): string;
export function validateClue(clue: unknown, date: string): string[];
