/**
 * A gentle daily streak: a day counts when you finish a task or play. One missed day a week is
 * forgiven; after that the streak quietly starts over (no guilt). Pure (tested).
 */
import { addDaysISO } from "@/lib/dates";

export type Streak = { count: number; best: number; last: string | null; forgiven: string | null };
export const NO_STREAK: Streak = { count: 0, best: 0, last: null, forgiven: null };

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Counts `day` as active. Days at or before the last active day change nothing. */
export function advanceStreak(s: Streak, day: string): Streak {
  if (s.last && day <= s.last) return s;
  const gap = s.last ? daysBetween(s.last, day) : Infinity;
  let count = 1;
  let forgiven = s.forgiven;
  if (gap === 1) count = s.count + 1;
  else if (gap === 2 && (!s.forgiven || daysBetween(s.forgiven, day) >= 7)) {
    count = s.count + 1;
    forgiven = addDaysISO(day, -1);
  }
  return { count, best: Math.max(s.best, count), last: day, forgiven };
}

/** The streak as it stands today: still alive if today or yesterday was active (or the day before, when forgivable). */
export function currentStreak(s: Streak, today: string): number {
  if (!s.last) return 0;
  const gap = daysBetween(s.last, today);
  if (gap <= 1) return s.count;
  if (gap === 2 && (!s.forgiven || daysBetween(s.forgiven, today) >= 7)) return s.count;
  return 0;
}
