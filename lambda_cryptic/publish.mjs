// Publishes the clues that are due: copies them from the queue to the site,
// then points latest.json and index.json at them. It catches up on any day
// it missed, and running it twice is harmless.

import { datesIn, INDEX, key, lastDueDate, LATEST } from "./schedule.mjs";

/**
 * @param {object} deps
 * @param {import("./store.mjs").Store} deps.store
 * @param {(date: string) => Promise<void>} deps.announce
 *   called once, with the newest date, when something was published
 * @param {() => Date} [deps.now]
 */
export function createPublisher({ store, announce, now = () => new Date() }) {
  return async function publish() {
    const due = lastDueDate(now());
    const live = await datesIn(store, "site");
    const fresh = (await datesIn(store, "queue")).filter(
      (date) => date <= due && !live.includes(date),
    );
    for (const date of fresh) {
      await store.put("site", key(date), await store.get("queue", key(date)));
    }

    // Written every time, so a run that failed halfway is put right.
    const dates = [...live, ...fresh].sort();
    const newest = dates.at(-1);
    if (newest) {
      await store.put("site", INDEX, JSON.stringify({ dates }));
      await store.put("site", LATEST, await store.get("site", key(newest)));
    }

    console.log(fresh.length > 0 ? `published ${fresh}` : "nothing to publish");
    if (fresh.length > 0) {
      await announce(newest);
    }
    return fresh;
  };
}
