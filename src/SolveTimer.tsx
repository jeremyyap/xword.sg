import { useSyncExternalStore } from "react";
import { formatTime, type Stopwatch } from "./stopwatch";

// The time as text, or nothing for an untimed solve.
export default function SolveTimer({ stopwatch }: { stopwatch: Stopwatch }) {
  const seconds = useSyncExternalStore(
    stopwatch.subscribe,
    stopwatch.getSeconds,
  );
  return seconds === null ? null : formatTime(seconds);
}
