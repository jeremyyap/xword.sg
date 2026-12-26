// The date of the newest published puzzle. Puzzles are published at 8am in
// Singapore, which is midnight UTC, so it's the date in UTC, but as midnight in the player's time
// zone, which is how the calendar handles dates.
export function getLatestDate(): Date {
  const now = new Date();
  return new Date(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
}
