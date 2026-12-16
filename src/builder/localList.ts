// A public visitor's word list, kept in this browser (IndexedDB: at 4 MB it's
// too big for localStorage). Until they edit it or load their own, they get
// Spread the Wordlist from the site.

export const DEFAULT_LIST_URL = "/wordlists/spreadthewordlist.dict";
export const DEFAULT_LIST_NAME = "Spread the Wordlist";

export type LocalList = { text: string; name: string; savedAt: string };

const DB = "xwordsg-builder";
const STORE = "wordlist";
const KEY = "current";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

// The visitor's own copy, if they've edited a list or loaded one.
export const readLocalList = () =>
  run<LocalList | undefined>("readonly", (s) => s.get(KEY)).then(
    (list) => list ?? null,
  );

export const writeLocalList = (list: LocalList) =>
  run<void>("readwrite", (s) => s.put(list, KEY));

export const clearLocalList = () =>
  run<void>("readwrite", (s) => s.delete(KEY));

export async function fetchDefaultList(): Promise<string> {
  const response = await fetch(DEFAULT_LIST_URL);
  if (!response.ok) {
    throw new Error(`The word list didn't download (${response.status}).`);
  }
  return response.text();
}
