// The clue being edited, kept in this browser until it's saved.
import { clueWords, type Clue } from "../../../lambda_cryptic/clue.mjs";
import type { ScheduledClue } from "./api";

export type Draft = {
  clue: Clue;
  // The saved copy it was opened from or last saved as.
  source: ScheduledClue | null;
};

const DRAFT_KEY = "cryptic:editor:draft";

export const newDraft = (date: string): Draft => ({
  clue: {
    date,
    clue: "",
    answer: "",
    definition: [],
    secondDefinition: [],
    indicators: [],
    indicatorNote: "",
    explanation: "",
  },
  source: null,
});

export function loadDraft(): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    return saved?.clue ? saved : newDraft("");
  } catch {
    return newDraft("");
  }
}

export function saveDraft(draft: Draft): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage full or disabled: it's only kept until the page closes.
  }
}

export function hasChanges({ clue, source }: Draft): boolean {
  const saved = source?.clue ?? newDraft(clue.date).clue;
  return (Object.keys(saved) as (keyof Clue)[]).some(
    (field) => JSON.stringify(saved[field]) !== JSON.stringify(clue[field]),
  );
}

// Changes the clue's text, keeping the marks on the words before and after
// the change.
export function withText(clue: Clue, text: string): Clue {
  const before = clueWords(clue.clue);
  const after = clueWords(text);
  const shortest = Math.min(before.length, after.length);
  let start = 0;
  while (start < shortest && before[start] === after[start]) {
    start++;
  }
  let end = 0;
  while (end < shortest - start && before.at(-1 - end) === after.at(-1 - end)) {
    end++;
  }
  // A single reworded word (still being typed, say) keeps its mark too.
  const isOneWord =
    before.length === after.length && before.length - start - end === 1;
  const remap = (marks: number[]) =>
    marks.flatMap((mark) => {
      if (mark < start || isOneWord) {
        return [mark];
      }
      return mark >= before.length - end
        ? [mark + after.length - before.length]
        : [];
    });
  return {
    ...clue,
    clue: text,
    definition: remap(clue.definition),
    secondDefinition: remap(clue.secondDefinition),
    indicators: remap(clue.indicators),
  };
}
