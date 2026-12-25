import { API_URL } from "./config";

// seconds: the solve time so far. Missing in saves from before solves were
// timed, and null for puzzles finished back then.
// revealedGrid, usedHints: missing in saves from before they were tracked.
export type SavedState = {
  inputGrid: string[][];
  seconds?: number | null;
  revealedGrid?: string[][];
  usedHints?: boolean;
};

// The SHA-256 of a POST body, which CloudFront requires to sign requests to
// the Lambda function URL (Origin Access Control). Computed ahead of time so
// a save can be sent synchronously when the tab is hidden.
export type PreparedSave = { body: string; hash: string };

const savePath = (date: string) => `${API_URL}/saves/${date}`;

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export async function prepareSave(state: SavedState): Promise<PreparedSave> {
  const body = JSON.stringify({ state: JSON.stringify(state) });
  return { body, hash: await sha256Hex(body) };
}

export async function fetchSave(
  token: string,
  date: string,
): Promise<SavedState | null> {
  const response = await fetch(savePath(date), {
    headers: { Accept: "application/json", "X-Auth-Token": token },
  });
  if (!response.ok) {
    throw new Error(`Loading the save failed: ${response.status}`);
  }
  const { state } = await response.json();
  return state ? JSON.parse(state) : null;
}

export async function sendSave(
  token: string,
  date: string,
  { body, hash }: PreparedSave,
  keepalive = false,
): Promise<void> {
  const response = await fetch(savePath(date), {
    method: "POST",
    body,
    keepalive,
    headers: {
      "Content-Type": "application/json",
      "X-Auth-Token": token,
      "x-amz-content-sha256": hash,
    },
  });
  if (!response.ok) {
    throw new Error(`Saving failed: ${response.status}`);
  }
}
