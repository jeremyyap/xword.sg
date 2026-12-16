// The builder API (lambda_builder/app.mjs), at /api/builder/*.
import { useAuth0 } from "@auth0/auth0-react";
import { useMemo } from "react";
import { sha256Hex } from "../api";
import { API_URL } from "../config";
import type { IpuzData } from "../CrosswordData";

export type PuzzleStatus = "published" | "queued";
export type ScheduledPuzzle = { date: string; status: PuzzleStatus };
export type Schedule = { puzzles: ScheduledPuzzle[]; firstOpenDate: string };
export type PastClue = { date: string; clue: string };
export type WordListState = { updatedAt: string | null };
export type WordListVersion = { id: string; savedAt: string; current: boolean };
export type WordChange =
  { word: string; score: number } | { word: string; remove: true };

export class ApiError extends Error {
  status: number;
  errors: string[];
  constructor(status: number, message: string, errors: string[] = []) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

// In development only, a token kept in localStorage stands in for Auth0, so
// the builder can be tested against a fake API without logging in.
export const DEV_TOKEN_KEY = "xwordsg:builder:dev-token";
export const devToken = () =>
  import.meta.env.DEV ? localStorage.getItem(DEV_TOKEN_KEY) : null;

export function useBuilderApi() {
  const { getAccessTokenSilently } = useAuth0();

  return useMemo(() => {
    const request = async <T>(
      method: string,
      path: string,
      body?: unknown,
    ): Promise<T> => {
      const token = devToken() ?? (await getAccessTokenSilently());
      if (!token) {
        throw new ApiError(401, "Log in to use the builder.");
      }
      const headers: Record<string, string> = {
        Accept: "application/json",
        "X-Auth-Token": token,
      };
      let text: string | undefined;
      if (body !== undefined) {
        text = JSON.stringify(body);
        headers["Content-Type"] = "application/json";
        // CloudFront signs requests to the function URL and needs the hash.
        headers["x-amz-content-sha256"] = await sha256Hex(text);
      }
      const response = await fetch(`${API_URL}/builder${path}`, {
        method,
        headers,
        body: text,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new ApiError(
          response.status,
          data.error ?? `The request failed (${response.status}).`,
          data.errors ?? [],
        );
      }
      return data as T;
    };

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
