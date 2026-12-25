// How often the time is added up while running.
const TICK_MS = 250;
// Longer gaps between ticks mean the device was asleep, so they don't count.
const MAX_GAP_MS = 5_000;

// Counts the seconds spent on a puzzle. It lives outside React state so that
// each tick redraws only the timer, not the whole board.
//
// The time is null for puzzles finished before solves were timed: there's no
// telling how long those took, so they stay untimed.
export class Stopwatch {
  private ms: number | null;
  private lastTick = 0;
  private interval: ReturnType<typeof setInterval> | undefined;
  private listeners = new Set<() => void>();

  constructor(seconds: number | null) {
    this.ms = seconds === null ? null : seconds * 1000;
  }

  // Arrow functions, so they can be passed around on their own.
  getSeconds = (): number | null =>
    this.ms === null ? null : Math.floor(this.ms / 1000);

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  set(seconds: number | null): void {
    this.ms = seconds === null ? null : seconds * 1000;
    this.notify();
  }

  start(): void {
    if (this.interval === undefined) {
      this.lastTick = performance.now();
      this.interval = setInterval(() => this.tick(), TICK_MS);
    }
  }

  stop(): void {
    if (this.interval !== undefined) {
      this.tick();
      clearInterval(this.interval);
      this.interval = undefined;
    }
  }

  private tick(): void {
    const now = performance.now();
    const gap = now - this.lastTick;
    this.lastTick = now;
    if (this.ms !== null && gap <= MAX_GAP_MS) {
      this.ms += gap;
      this.notify();
    }
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
}

// 83 -> "1:23", 3723 -> "1:02:03"
export function formatTime(seconds: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}`
    : `${minutes}:${pad(seconds % 60)}`;
}
