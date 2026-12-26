// The date of the newest published puzzle, as midnight in the player's time
// zone, which is how the calendar handles dates. Puzzles are published at 8am
// in Singapore, which is midnight UTC, so it's the date in UTC.
export function getLatestDate(): Date {
  const now = new Date();
  return new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}
