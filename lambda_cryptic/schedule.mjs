// Where clues are kept, and when they go live. The queue and site buckets
// both hold cryptics/YYYY-MM-DD.json; the site also has latest.json and
// index.json, the list of published dates.

export const PREFIX = "cryptics/";
export const key = (date) => `${PREFIX}${date}.json`;
export const LATEST = key("latest");
export const INDEX = key("index");

const DATE_KEY = new RegExp(`^${PREFIX}(\\d{4}-\\d{2}-\\d{2})\\.json$`);

// The newest date due by now. Clues are published at 8am in Singapore
// (UTC+8), which is midnight UTC, so it's simply the date in UTC.
export const lastDueDate = (now) => now.toISOString().slice(0, 10);

// The first date still waiting to be published.
export function firstOpenDate(now) {
  const date = new Date(`${lastDueDate(now)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

// The dates of the clues in a bucket, oldest first.
export const datesIn = async (store, bucket) =>
  (await store.list(bucket))
    .map((k) => DATE_KEY.exec(k)?.[1])
    .filter(Boolean)
    .sort();
