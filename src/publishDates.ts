// Puzzles are published at 10am in Singapore, which is 2am UTC.
const PUBLISH_HOUR_UTC = 2;

// The date of the newest published puzzle, as midnight in the player's time
// zone, which is how the calendar handles dates.
export function getLatestDate(): Date {
  const shifted = new Date(Date.now() - PUBLISH_HOUR_UTC * 60 * 60 * 1000);
  return new Date(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
}
