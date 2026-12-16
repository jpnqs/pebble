/**
 * A gentle daily streak: a day counts when you finish a task or play. One missed day a week is
 * forgiven; after that the streak quietly starts over (no guilt). A day checked in as rough or low
 * (`rest` days) pauses the streak instead: it neither counts nor breaks it. Pure (tested).
 *
 * Rest days are only passed in by the server, as dates: the mood itself never reaches Pebble Mode.
 */
import { addDaysISO } from "@/lib/dates";

export type Streak = { count: number; best: number; last: string | null; forgiven: string | null };
export const NO_STREAK: Streak = { count: 0, best: 0, last: null, forgiven: null };

/** Days that pause the streak (ISO dates). */
export type RestDays = ReadonlySet<string> | readonly string[];

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Days strictly between `from` and `to` that weren't rest days, and the latest of them. */
function missedBetween(from: string, to: string, rest: RestDays) {
  const set = rest instanceof Set ? rest : new Set(rest as readonly string[]);
  let missed = 0;
  let latest: string | null = null;
  for (let day = addDaysISO(from, 1); day < to; day = addDaysISO(day, 1)) {
    if (set.has(day)) continue;
    missed++;
    latest = day;
    if (missed > 1) break;
  }
  return { missed, latest };
}

const canForgive = (s: Streak, day: string) => !s.forgiven || daysBetween(s.forgiven, day) >= 7;

/** Counts `day` as active. Days at or before the last active day change nothing. */
export function advanceStreak(s: Streak, day: string, rest: RestDays = []): Streak {
  if (s.last && day <= s.last) return s;
  let count = 1;
  let forgiven = s.forgiven;
  if (s.last) {
    const { missed, latest } = missedBetween(s.last, day, rest);
    if (missed === 0) count = s.count + 1;
    else if (missed === 1 && canForgive(s, day)) {
      count = s.count + 1;
      forgiven = latest;
    }
  }
  return { count, best: Math.max(s.best, count), last: day, forgiven };
}

/** The streak as it stands today: alive while no more than a forgivable day was missed since the last active one. */
export function currentStreak(s: Streak, today: string, rest: RestDays = []): number {
  if (!s.last) return 0;
  if (today <= s.last) return s.count;
  const { missed } = missedBetween(s.last, today, rest);
  if (missed === 0) return s.count;
  if (missed === 1 && canForgive(s, today)) return s.count;
  return 0;
}
