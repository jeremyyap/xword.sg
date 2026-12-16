import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  type BuilderApi,
  type PastClue,
  type WordChange,
} from "./api";
import type { FillList, FillResult, FillSlot } from "./autofill";
import type { WorkerRequest } from "./autofill.worker";
import {
  clearLocalList,
  DEFAULT_LIST_NAME,
  fetchDefaultList,
  readLocalList,
  writeLocalList,
} from "./localList";
import { MIN_SUGGEST_SCORE, serializeWordList, WordIndex } from "./words";

export type WordListStatus = "loading" | "ready" | "missing" | "error";

export type WordListInfo = {
  // When it was last saved: to the server, or (public) in this browser.
  updatedAt: string | null;
  name: string;
  // Public only: the visitor's own copy (edited or loaded from a file)
  // rather than the default list.
  own: boolean;
};

// Changes go to the server in batches of this many (the API takes 64 KB).
const BATCH = 1000;

// The word list. For editors (api given) it's the private shared list:
// loaded once through a signed link, edited here straight away, and saved to
// the server in batches when asked. For public visitors (api null) it's
// Spread the Wordlist, or their own copy kept in this browser.
export function useWordList(api: BuilderApi | null) {
  const [status, setStatus] = useState<WordListStatus>("loading");
  const [index, setIndex] = useState<WordIndex | null>(null);
  const [state, setState] = useState<WordListInfo | null>(null);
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
  // Repeat penalties from past puzzles (see words.ts), kept across reloads.
  const penalties = useRef(new Map<string, number>());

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

  // The list's text and what to say about it.
  const fetchList = useCallback(async (): Promise<{
    text: string;
    info: WordListInfo;
  }> => {
    if (!api) {
      const own = await readLocalList().catch(() => null);
      if (own) {
        return {
          text: own.text,
          info: { updatedAt: own.savedAt, name: own.name, own: true },
        };
      }
      return {
        text: await fetchDefaultList(),
        info: { updatedAt: null, name: DEFAULT_LIST_NAME, own: false },
      };
    }
    const { url, updatedAt } = await api.wordList();
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`The word list didn't download (${response.status}).`);
    }
    return {
      text: await response.text(),
      info: { updatedAt, name: "Xword SG", own: false },
    };
  }, [api]);

  // Loads the list. Status starts as "loading"; reload sets it again.
  const load = useCallback(
    () =>
      fetchList()
        .then(({ text, info }) => {
          const loaded = WordIndex.fromText(text);
          loaded.setPenalties(penalties.current);
          setIndex(loaded);
          setCount(loaded.scores.size);
          setState(info);
          setPending(new Map());
          setStatus("ready");
          // After a double effect in development, the worker is a new one.
          queueMicrotask(() => {
            post({ type: "load", text });
            post({ type: "penalties", penalties: [...penalties.current] });
          });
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
    [fetchList],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Ranks past answers lower in fill; doesn't change their scores.
  const setPenalties = useCallback(
    (next: Map<string, number>) => {
      penalties.current = next;
      index?.setPenalties(next);
      post({ type: "penalties", penalties: [...next] });
      setVersion((v) => v + 1);
    },
    [index],
  );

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
    if (pending.size === 0 || !index) return;
    setSaving(true);
    setError(null);
    if (!api) {
      // Public: the whole list, as edited, into this browser.
      try {
        const savedAt = new Date().toISOString();
        const name = state?.own
          ? state.name
          : `${state?.name ?? "List"}, edited`;
        await writeLocalList({
          text: serializeWordList(index.scores),
          name,
          savedAt,
        });
        setState({ updatedAt: savedAt, name, own: true });
        setPending(new Map());
      } catch {
        setError("Saving the word list in this browser failed.");
      } finally {
        setSaving(false);
      }
      return;
    }
    const changes: WordChange[] = [...pending].map(([word, score]) =>
      score === null ? { word, remove: true } : { word, score },
    );
    try {
      for (let i = 0; i < changes.length; i += BATCH) {
        const result = await api.changeWords(changes.slice(i, i + BATCH));
        setState((s) => ({
          name: s?.name ?? "Xword SG",
          own: false,
          updatedAt: result.updatedAt,
        }));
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
  }, [api, index, pending, state]);

  // Makes an earlier saved version current (see WordListDialog).
  const restore = useCallback(
    async (versionId: string) => {
      setError(null);
      if (!api) return;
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
    link.download = api ? "xwordsg.dict" : "wordlist.dict";
    link.click();
    URL.revokeObjectURL(link.href);
  }, [api, index]);

  // Public: use a list from a file instead (kept in this browser), or go
  // back to the default. Unsaved edits are dropped either way.
  const openFile = useCallback(
    async (text: string, name: string) => {
      if (api) return;
      const words = WordIndex.fromText(text).scores.size;
      if (words === 0) {
        setError(`${name} has no "WORD;score" lines.`);
        return;
      }
      setError(null);
      await writeLocalList({ text, name, savedAt: new Date().toISOString() });
      setStatus("loading");
      await load();
    },
    [api, load],
  );

  const openDefault = useCallback(async () => {
    if (api) return;
    await clearLocalList();
    setStatus("loading");
    await load();
  }, [api, load]);

  const autofill = useCallback(
    (grid: string[][], slots: FillSlot[], minScore: number, avoid?: string[]) =>
      new Promise<FillResult>((resolve) => {
        const id = nextFill.current++;
        fills.current.set(id, resolve);
        post({ type: "fill", id, grid, slots, minScore, avoid });
      }),
    [],
  );

  // For each word placed in `cells`: can the rest of the grid still be
  // filled? (null: not settled in time.) With `base`, also asks the same of
  // the grid as it is. The worker does one request at a time, so callers
  // should send a few words at once.
  const checkWords = useCallback(
    (
      grid: string[][],
      slots: FillSlot[],
      cells: [number, number][],
      words: string[],
      base: boolean,
      timeLimitMs = 150,
    ) =>
      new Promise<{ base: boolean | null; results: (boolean | null)[] }>(
        (resolve) => {
          const id = nextFill.current++;
          fills.current.set(id, resolve);
          post({
            type: "check",
            id,
            grid,
            slots,
            minScore: MIN_SUGGEST_SCORE,
            cells,
            words,
            timeLimitMs,
            base,
          });
        },
      ),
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
    setPenalties,
    save,
    restore,
    download,
    openFile,
    openDefault,
    shared: api !== null,
    autofill,
    listFills,
    checkWords,
    reload: () => {
      setStatus("loading");
      setError(null);
      load();
    },
  };
}

export type WordList = ReturnType<typeof useWordList>;

// Every clue used so far, by answer (editors only: none for the public).
export function usePastClues(api: BuilderApi | null) {
  const [clues, setClues] = useState<Record<string, PastClue[]> | null>(null);
  // The public has no past puzzles to check: clues stay null, so nothing
  // about repeats is shown.
  const reload = useCallback(
    () =>
      api
        ? api
            .clues()
            .then((result) => setClues(result.clues))
            .catch(() => setClues((current) => current ?? {}))
        : Promise.resolve(),
    [api],
  );
  useEffect(() => {
    reload();
  }, [reload]);
  return { clues, reload };
}
