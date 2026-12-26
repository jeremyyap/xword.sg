// The builder API (lambda_builder/app.mjs), at /api/builder/*.
import { useAuth0 } from "@auth0/auth0-react";
import type { FeedbackSummary } from "@jeremyyap/shared/lambda/feedback";
import { createRequest } from "@jeremyyap/shared/web/request";
import { useMemo } from "react";
import { API_URL } from "../config";
import type { IpuzData } from "../CrosswordData";

export { ApiError } from "@jeremyyap/shared/web/request";

export type PuzzleStatus = "published" | "queued";
export type ScheduledPuzzle = { date: string; status: PuzzleStatus };
export type Schedule = { puzzles: ScheduledPuzzle[]; firstOpenDate: string };
export type PastClue = { date: string; clue: string };
export type WordListState = { updatedAt: string | null };
export type WordListVersion = { id: string; savedAt: string; current: boolean };
export type WordChange =
  { word: string; score: number } | { word: string; remove: true };

// In development only, a token kept in localStorage stands in for Auth0, so
// the builder can be tested against a fake API without logging in.
export const DEV_TOKEN_KEY = "xwordsg:builder:dev-token";
export const devToken = () =>
  import.meta.env.DEV ? localStorage.getItem(DEV_TOKEN_KEY) : null;

export function useBuilderApi() {
  const { getAccessTokenSilently } = useAuth0();

  return useMemo(() => {
    const request = createRequest(
      `${API_URL}/builder`,
      async () => devToken() ?? (await getAccessTokenSilently()),
    );

    return {
      me: () => request<{ sub: string; admin: boolean }>("GET", "/me"),
      schedule: () => request<Schedule>("GET", "/puzzles"),
      get: (date: string) =>
        request<{ status: PuzzleStatus; puzzle: IpuzData }>(
          "GET",
          `/puzzles/${date}`,
        ),
      save: (date: string, puzzle: IpuzData) =>
        request<{ status: PuzzleStatus }>("PUT", `/puzzles/${date}`, puzzle),
      remove: (date: string) => request("DELETE", `/puzzles/${date}`),
      move: (date: string, to: string) =>
        request<{ date: string; status: PuzzleStatus }>(
          "POST",
          `/puzzles/${date}/move`,
          { to },
        ),
      // Up to 31 days, without those that have none.
      feedback: (from: string, to: string) =>
        request<{ feedback: FeedbackSummary[] }>(
          "GET",
          `/feedback?from=${from}&to=${to}`,
        ),
      removeFeedback: (date: string, id: string) =>
        request("DELETE", `/feedback/${date}/${id}`),
      clues: () =>
        request<{ clues: Record<string, PastClue[]> }>("GET", "/clues"),
      wordList: () =>
        request<WordListState & { url: string }>("GET", "/wordlist"),
      changeWords: (changes: WordChange[]) =>
        request<WordListState & { count: number }>(
          "POST",
          "/wordlist/changes",
          { changes },
        ),
      wordListVersions: () =>
        request<{ versions: WordListVersion[] }>("GET", "/wordlist/versions"),
      restoreWords: (versionId: string) =>
        request<WordListState & { count: number }>(
          "POST",
          "/wordlist/restore",
          { versionId },
        ),
    };
  }, [getAccessTokenSilently]);
}

export type BuilderApi = ReturnType<typeof useBuilderApi>;
