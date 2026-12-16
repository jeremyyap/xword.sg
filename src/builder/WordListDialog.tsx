import { useMemo, useState } from "react";
import Modal from "../Modal";
import { ApiError, type BuilderApi, type WordListVersion } from "./api";
import { DEFAULT_LIST_NAME } from "./localList";
import type { WordList } from "./useWordList";
import { DEFAULT_NEW_SCORE, scoreLabel } from "./words";

const SHOWN = 100;

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-SG", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "never";

// Search, rescore, add and remove words; save, download or restore.
export default function WordListDialog({
  api,
  words,
  onHide,
}: {
  // null for the public builder: their list is kept in this browser.
  api: BuilderApi | null;
  words: WordList;
  onHide: () => void;
}) {
  // Earlier saved versions, once asked for.
  const [versions, setVersions] = useState<
    WordListVersion[] | "loading" | string | null
  >(null);
  const [query, setQuery] = useState("");
  const term = query.toUpperCase().replace(/[^A-Z?.]/g, "");
  const { index, version } = words;

  // A word ("KIASU") finds words starting with it; ? or . is any letter
  // ("K?A?U"). Low scores are included here, unlike in suggestions.
  const results = useMemo(() => {
    if (!index || term.length < 2) return [];
    const found: [string, number][] = [];
    if (/[?.]/.test(term)) {
      const re = new RegExp(`^${term.replace(/[?.]/g, "[A-Z]")}$`);
      for (const [word, score] of index.scores) {
        if (re.test(word)) found.push([word, score]);
      }
    } else {
      for (const [word, score] of index.scores) {
        if (word.startsWith(term)) found.push([word, score]);
      }
    }
    return found
      .sort((a, b) => a[0].length - b[0].length || (a[0] < b[0] ? -1 : 1))
      .slice(0, SHOWN);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, version, term]);

  const isNew =
    /^[A-Z]{2,}$/.test(term) &&
    index !== null &&
    index.score(term) === undefined;

  const showVersions = () => {
    if (!api) return;
    setVersions("loading");
    api.wordListVersions().then(
      (result) => setVersions(result.versions),
      (e) =>
        setVersions(
          e instanceof ApiError ? e.message : "Couldn't load earlier versions.",
        ),
    );
  };

  const restore = async (version: WordListVersion) => {
    if (
      confirm(
        `Go back to the word list as saved ${when(version.savedAt)}? Changes since then are undone${words.pending.size ? ", including unsaved ones" : ""}. The current list stays in the history, so you can switch back.`,
      )
    ) {
      await words.restore(version.id);
      setVersions(null);
    }
  };

  return (
    <Modal onHide={onHide}>
      <h3>Word list</h3>
      <div className="wordlist">
        <p className="builder-note">
          {api ? (
            <>
              {words.count.toLocaleString()} words. Saved{" "}
              {when(words.state?.updatedAt ?? null)}.
            </>
          ) : (
            <>
              {words.state?.name ?? "The list"}: {words.count.toLocaleString()}{" "}
              words
              {words.state?.own
                ? `, kept in this browser since ${when(words.state.updatedAt)}.`
                : "."}
            </>
          )}{" "}
          Scores: 50+ clean, 40s fine, below 40 not suggested, 0 never used.
        </p>
        <input
          type="search"
          className="wordlist-search"
          placeholder="Find a word, or a pattern like K?A?U"
          aria-label="Find a word"
          value={query}
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
        />
        {isNew && (
          <p>
            {term} isn&rsquo;t in your list.{" "}
            <button
              type="button"
              className="plain-button builder-tool"
              onClick={() => words.setScore(term, DEFAULT_NEW_SCORE)}
            >
              Add at {DEFAULT_NEW_SCORE}
            </button>
          </p>
        )}
        {results.length > 0 && (
          <ul className="wordlist-results">
            {results.map(([word, score]) => (
              <li key={word}>
                <span className="wordlist-word">{word}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  aria-label={`Score for ${word}`}
                  value={score}
                  onChange={(e) => {
                    const n = Number.parseInt(e.target.value, 10);
                    if (Number.isInteger(n) && n >= 0 && n <= 100) {
                      words.setScore(word, n);
                    }
                  }}
                />
                <span className="fill-date">{scoreLabel(score)}</span>
                <button
                  type="button"
                  className="plain-button link-button"
                  onClick={() => words.setScore(word, null)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {term.length >= 2 && results.length === 0 && !isNew && (
          <p>No words match.</p>
        )}

        {words.error && (
          <p className="builder-error" role="alert">
            {words.error}
          </p>
        )}
        <div className="wordlist-actions">
          <button
            type="button"
            className="plain-button back-to-latest"
            disabled={words.pending.size === 0 || words.saving}
            onClick={words.save}
          >
            {words.saving
              ? "Saving…"
              : words.pending.size === 0
                ? "No changes to save"
                : `Save ${words.pending.size} change${words.pending.size === 1 ? "" : "s"}`}
          </button>
          <button
            type="button"
            className="plain-button builder-tool"
            onClick={words.download}
          >
            Download list
          </button>
          {api ? (
            <button
              type="button"
              className="plain-button builder-tool"
              aria-expanded={versions !== null}
              onClick={() =>
                versions === null ? showVersions() : setVersions(null)
              }
            >
              Earlier versions
            </button>
          ) : (
            <>
              <label className="plain-button builder-tool wordlist-file">
                Use your own list…
                <input
                  type="file"
                  accept=".dict,.txt,text/plain"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (
                      words.pending.size === 0 ||
                      confirm("Drop your unsaved word list changes?")
                    ) {
                      await words.openFile(await file.text(), file.name);
                    }
                  }}
                />
              </label>
              {words.state?.own && (
                <button
                  type="button"
                  className="plain-button builder-tool"
                  onClick={() => {
                    if (
                      confirm(
                        `Go back to ${DEFAULT_LIST_NAME}? Your list in this browser (${words.state?.name}) is deleted: Download it first to keep it.`,
                      )
                    ) {
                      words.openDefault();
                    }
                  }}
                >
                  Use {DEFAULT_LIST_NAME}
                </button>
              )}
            </>
          )}
        </div>
        {!api ? (
          <p className="builder-note">
            Your list and its changes stay in this browser; Download keeps a
            copy. A list is one <code>WORD;score</code> per line.{" "}
            <a href="https://www.spreadthewordlist.com">{DEFAULT_LIST_NAME}</a>{" "}
            is by Brooke Husic and Enrique Henestroza Anguiano, licensed{" "}
            <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">
              CC BY-NC-SA 4.0
            </a>
            .
          </p>
        ) : versions === null ? (
          <p className="builder-note">
            Each save keeps the version it replaced; the last 30 can be
            restored.
          </p>
        ) : versions === "loading" ? (
          <p className="builder-note">Loading earlier versions…</p>
        ) : typeof versions === "string" ? (
          <p className="builder-error">{versions}</p>
        ) : (
          <section className="wordlist-versions" aria-label="Earlier versions">
            <p className="builder-note">
              Each save keeps the version it replaced; the last 30 are listed.
              Restoring is a save too, so it can be undone here.
            </p>
            <ul>
              {versions.map((v) => (
                <li key={v.id}>
                  <span>{when(v.savedAt)}</span>
                  {v.current ? (
                    <span className="builder-note">current</span>
                  ) : (
                    <button
                      type="button"
                      className="plain-button builder-tool"
                      onClick={() => restore(v)}
                    >
                      Restore
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}
