// Drafts are kept in this browser only, saved on every change.
import type { Draft } from "./model";

const DRAFTS_KEY = "xwordsg:builder:drafts";
const CURRENT_KEY = "xwordsg:builder:current";

export function loadDrafts(): Record<string, Draft> {
  try {
    const drafts = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "{}");
    return drafts && typeof drafts === "object" ? drafts : {};
  } catch {
    return {};
  }
}

export function saveDraft(draft: Draft) {
  const drafts = loadDrafts();
  drafts[draft.id] = draft;
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  localStorage.setItem(CURRENT_KEY, draft.id);
}

export function deleteDraft(id: string) {
  const drafts = loadDrafts();
  delete drafts[id];
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
}

// The draft open when the page was last used.
export function loadCurrentDraft(): Draft | null {
  const id = localStorage.getItem(CURRENT_KEY);
  return (id && loadDrafts()[id]) || null;
}
