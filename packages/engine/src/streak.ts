/**
 * Day streak of a duo: consecutive calendar days (in the duo's time zone) on
 * which at least one game was finished. A streak stays alive until the end of
 * the day after the last game, so "played yesterday, not yet today" still counts.
 */
export interface DayStreak {
  /** Consecutive days ending today, or yesterday if nothing was played today yet. */
  current: number;
  /** Longest run ever recorded. */
  best: number;
  playedToday: boolean;
  /** Current week, Monday first: true when a game was finished that day. */
  week: boolean[];
  /** Index of today in `week` (0 = Monday). */
  todayIndex: number;
}

export const DEFAULT_TIME_ZONE = "Europe/Paris";

function dayKey(d: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Day number since the epoch for a YYYY-MM-DD key (calendar arithmetic, no time zone). */
function dayIndex(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Math.round(Date.UTC(y!, m! - 1, d!) / 86_400_000);
}

export function computeDayStreak(finishedAt: Date[], now: Date, timeZone: string = DEFAULT_TIME_ZONE): DayStreak {
  const days = [...new Set(finishedAt.map((d) => dayIndex(dayKey(d, timeZone))))].sort((a, b) => a - b);
  const today = dayIndex(dayKey(now, timeZone));
  const played = new Set(days);

  let best = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && days[i] === days[i - 1]! + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }

  const start = played.has(today) ? today : played.has(today - 1) ? today - 1 : null;
  let current = 0;
  if (start !== null) for (let d = start; played.has(d); d--) current++;

  // 1970-01-01 was a Thursday: (dayIndex + 3) % 7 gives 0 for Monday.
  const todayIndex = (((today + 3) % 7) + 7) % 7;
  const monday = today - todayIndex;
  const week = Array.from({ length: 7 }, (_, i) => played.has(monday + i));

  return { current, best: Math.max(best, current), playedToday: played.has(today), week, todayIndex };
}
