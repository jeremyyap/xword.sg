import type { Schedule } from "./api";
import { humanDate } from "./dates";
import type { Draft } from "./model";

// What Save will do with a draft, worked out before asking.
export type SavePlan =
  | { kind: "blocked"; reason: string }
  | { kind: "update"; date: string; status: "published" | "queued" }
  | { kind: "move"; from: string; to: string }
  | { kind: "new"; date: string; replacesQueued: boolean };

export function planSave(draft: Draft, schedule: Schedule): SavePlan {
  const date = draft.title;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { kind: "blocked", reason: "Pick a date first." };
  }
  const source = draft.source;
  const taken = schedule.puzzles.find((p) => p.date === date);
  if (source && source.date === date) {
    return { kind: "update", date, status: source.status };
  }
  if (taken?.status === "published") {
    return {
      kind: "blocked",
      reason: `${humanDate(date)} already has a published puzzle. To edit it, open it from Schedule.`,
    };
  }
  if (date < schedule.firstOpenDate) {
    return {
      kind: "blocked",
      reason: `${humanDate(date)} has passed, so it can't be scheduled.`,
    };
  }
  if (source?.status === "queued" && !taken) {
    return { kind: "move", from: source.date, to: date };
  }
  return { kind: "new", date, replacesQueued: taken?.status === "queued" };
}
