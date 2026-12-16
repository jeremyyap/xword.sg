// The word list: one "WORD;score" per line. Scores run 0-100: 50+ is clean,
// 40s are fine, lower ones aren't suggested, and 0 means never use.

export const MAX_WORD_LENGTH = 30;
const WORD = /^[A-Z]+$/;

export function parseWordList(text) {
  const entries = new Map();
  for (const line of text.split("\n")) {
    const [word, score] = line.trim().split(";");
    if (!word || !WORD.test(word)) continue;
    entries.set(
      word,
      Math.max(0, Math.min(100, Number.parseInt(score, 10) || 0)),
    );
  }
  return entries;
}

export function serializeWordList(entries) {
  return [...entries.keys()]
    .sort()
    .map((word) => `${word};${entries.get(word)}`)
    .join("\n")
    .concat("\n");
}

// Changes from the builder: [{ word, score }] sets an entry (adding it if
// new), [{ word, remove: true }] deletes one. Returns problems, if any.
export function checkChanges(changes) {
  if (!Array.isArray(changes) || changes.length === 0) {
    return ["Expected { changes: [...] } with at least one change."];
  }
  const problems = [];
  changes.forEach((change, i) => {
    const word = change?.word;
    if (
      typeof word !== "string" ||
      !WORD.test(word) ||
      word.length > MAX_WORD_LENGTH
    ) {
      problems.push(
        `Change ${i + 1}: words are A to Z, up to ${MAX_WORD_LENGTH} letters.`,
      );
    } else if (change.remove === true) {
      // nothing else to check
    } else if (
      !Number.isInteger(change.score) ||
      change.score < 0 ||
      change.score > 100
    ) {
      problems.push(`${word}: scores are whole numbers from 0 to 100.`);
    }
  });
  return problems;
}

export function applyChanges(entries, changes) {
  for (const { word, score, remove } of changes) {
    if (remove) {
      entries.delete(word);
    } else {
      entries.set(word, score);
    }
  }
  return entries;
}

// Applies changes to the stored list, re-reading and retrying if someone
// else saved in between, so neither save loses the other's changes.
// Returns the new number of words, or null if there's no list yet.
export async function saveChanges(store, changes, attempts = 3) {
  for (let attempt = 1; ; attempt++) {
    const current = await store.read();
    if (!current) return null;
    const entries = applyChanges(parseWordList(current.text), changes);
    try {
      await store.write(serializeWordList(entries), current.etag);
      return entries.size;
    } catch (err) {
      if (err.name !== "PreconditionFailed" || attempt >= attempts) throw err;
    }
  }
}
