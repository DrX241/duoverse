import { describe, expect, it } from "vitest";
import { computeDayStreak } from "./streak";

// Noon in Paris (UTC+1 in December) to stay clear of day boundaries.
const day = (iso: string, hour = 11) => new Date(`${iso}T${String(hour).padStart(2, "0")}:00:00Z`);

describe("computeDayStreak", () => {
  it("is empty without games", () => {
    const s = computeDayStreak([], day("2026-12-12"));
    expect(s).toMatchObject({ current: 0, best: 0, playedToday: false });
    expect(s.week).toEqual([false, false, false, false, false, false, false]);
  });

  it("counts consecutive days ending today, several games a day counting once", () => {
    const s = computeDayStreak([day("2026-12-10"), day("2026-12-11"), day("2026-12-11", 15), day("2026-12-12")], day("2026-12-12", 20));
    expect(s.current).toBe(3);
    expect(s.playedToday).toBe(true);
  });

  it("keeps the streak alive until the end of the day after the last game", () => {
    const s = computeDayStreak([day("2026-12-10"), day("2026-12-11")], day("2026-12-12", 21));
    expect(s.current).toBe(2);
    expect(s.playedToday).toBe(false);
  });

  it("breaks after a missed day but remembers the best run", () => {
    const s = computeDayStreak([day("2026-12-01"), day("2026-12-02"), day("2026-12-03"), day("2026-12-09")], day("2026-12-12"));
    expect(s.current).toBe(0);
    expect(s.best).toBe(3);
  });

  it("uses the duo's time zone, not UTC", () => {
    // 23:30 UTC on the 11th is already the 12th in Paris.
    const s = computeDayStreak([new Date("2026-12-11T23:30:00Z")], day("2026-12-12"));
    expect(s.playedToday).toBe(true);
  });

  it("maps the current week Monday first", () => {
    // 2026-12-12 is a Saturday.
    const s = computeDayStreak([day("2026-12-07"), day("2026-12-12")], day("2026-12-12"));
    expect(s.todayIndex).toBe(5);
    expect(s.week).toEqual([true, false, false, false, false, true, false]);
  });
});
