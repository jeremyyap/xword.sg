import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  type BuilderApi,
  type PastClue,
  type WordChange,
  type WordListState,
} from "./api";
import type { FillList, FillResult, FillSlot } from "./autofill";
import type { WorkerRequest } from "./autofill.worker";
import { serializeWordList, WordIndex } from "./words";

export type WordListStatus = "loading" | "ready" | "missing" | "error";

// Changes go to the server in batches of this many (the API takes 64 KB).
const BATCH = 1000;

// The private word list: loaded once through a signed link, edited here
// straight away, and saved in batches when asked.
export function useWordList(api: BuilderApi) {
  const [status, setStatus] = useState<WordListStatus>("loading");
  const [index, setIndex] = useState<WordIndex | null>(null);
  const [state, setState] = useState<WordListState | null>(null);
  const [count, setCount] = useState(0);
  // Bumped on every edit, so views of the index re-render.
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState<Map<string, number | null>>(
    () => new Map(),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null);
  // Requests to the worker waiting for an answer, by id.
  const fills = useRef(new Map<number, (result: never) => void>());
  const nextFill = useRef(1);

  const post = (message: WorkerRequest) => worker.current?.postMessage(message);

  useEffect(() => {
    const w = new Worker(new URL("./autofill.worker.ts", import.meta.url), {
      type: "module",
    });
    w.onmessage = (event: MessageEvent<{ id: number; result: never }>) => {
      fills.current.get(event.data.id)?.(event.data.result);
      fills.current.delete(event.data.id);
    };
    worker.current = w;
    return () => {
      w.terminate();
      worker.current = null;
    };
  }, []);

  // Loads the list. Status starts as "loading"; reload sets it again.
  const load = useCallback(
    () =>
      api
        .wordList()
        .then(async ({ url, ...info }) => {
          const response = await fetch(url);
          if (!response.ok) {
            throw new Error(
              `The word list didn't download (${response.status}).`,
            );
          }
          return { text: await response.text(), info };
        })
        .then(({ text, info }) => {
          const loaded = WordIndex.fromText(text);
          setIndex(loaded);
          setCount(loaded.scores.size);
          setState(info);
          setPending(new Map());
          setStatus("ready");
          // After a double effect in development, the worker is a new one.
          queueMicrotask(() => post({ type: "load", text }));
        })
        .catch((e) => {
          if (e instanceof ApiError && e.status === 404) {
            setStatus("missing");
          } else {
            setStatus("error");
            setError(
              e instanceof Error ? e.message : "The word list didn't load.",
            );
          }
        }),
    [api],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Sets a word's score (adding it if new); null removes it.
  const setScore = useCallback(
    (word: string, score: number | null) => {
      if (!index) return;
      index.set(word, score);
      post({ type: "set", word, score });
      setPending((current) => new Map(current).set(word, score));
      setCount(index.scores.size);
      setVersion((v) => v + 1);
    },
    [index],
  );

  const save = useCallback(async () => {
    if (pending.size === 0) return;
    setSaving(true);
    setError(null);
    const changes: WordChange[] = [...pending].map(([word, score]) =>
      score === null ? { word, remove: true } : { word, score },
    );
    try {
      for (let i = 0; i < changes.length; i += BATCH) {
        const result = await api.changeWords(changes.slice(i, i + BATCH));
        setState({ updatedAt: result.updatedAt });
        // Drop what's saved, keeping anything edited meanwhile.
        const saved = changes.slice(i, i + BATCH);
        setPending((current) => {
          const next = new Map(current);
          for (const change of saved) {
            const score = "remove" in change ? null : change.score;
            if (next.get(change.word) === score) next.delete(change.word);
          }
          return next;
        });
      }
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : "Saving the word list failed.",
      );
    } finally {
      setSaving(false);
    }
  }, [api, pending]);

  // Makes an earlier saved version current (see WordListDialog).
  const restore = useCallback(
    async (versionId: string) => {
      setError(null);
      try {
        await api.restoreWords(versionId);
        setStatus("loading");
        await load();
      } catch (e) {
        setError(
          e instanceof ApiError ? e.message : "Restoring that version failed.",
        );
      }
    },
    [api, load],
  );

  const download = useCallback(() => {
    if (!index) return;
    const blob = new Blob([serializeWordList(index.scores)], {
      type: "text/plain",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "xwordsg.dict";
    link.click();
    URL.revokeObjectURL(link.href);
  }, [index]);

  const autofill = useCallback(
    (grid: string[][], slots: FillSlot[], minScore: number, avoid?: string[]) =>
      new Promise<FillResult>((resolve) => {
        const id = nextFill.current++;
        fills.current.set(id, resolve);
        post({ type: "fill", id, grid, slots, minScore, avoid });
      }),
    [],
  );

  // Every fill of the empty squares, if there are few enough to list.
  const listFills = useCallback(
    (grid: string[][], slots: FillSlot[], minScore: number) =>
      new Promise<FillList>((resolve) => {
        const id = nextFill.current++;
        fills.current.set(id, resolve);
        post({ type: "list", id, grid, slots, minScore });
      }),
    [],
  );

  // Unsaved word list edits would be lost on leaving.
  useEffect(() => {
    if (pending.size === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending.size]);

  return {
    status,
    index,
    version,
    count,
    state,
    pending,
    saving,
    error,
    setScore,
    save,
    restore,
    download,
    autofill,
    listFills,
    reload: () => {
      setStatus("loading");
      setError(null);
      load();
    },
  };
}

export type WordList = ReturnType<typeof useWordList>;

// Every clue used so far, by answer.
export function usePastClues(api: BuilderApi) {
  const [clues, setClues] = useState<Record<string, PastClue[]> | null>(null);
  const reload = useCallback(
    () =>
      api
        .clues()
        .then((result) => setClues(result.clues))
        .catch(() => setClues((current) => current ?? {})),
    [api],
  );
  useEffect(() => {
    reload();
  }, [reload]);
  return { clues, reload };
}
