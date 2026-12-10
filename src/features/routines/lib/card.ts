/**
 * Which routine card (if any) Today shows. Pure: unit-tested in card.test.ts.
 * At most one card; nothing when there is nothing gentle to suggest.
 */
import { addDaysISO, type ISODate } from "@/lib/dates";

export type CardRun = {
  routineKey: string;
  completed: boolean;
  /** "Not today" was pressed for this routine on this date. */
  dismissed: boolean;
};

export type CardCustomRoutine = {
  id: string;
  name: string;
  weekdays: number[];
  time: string | null;
  active: boolean;
};

export type CardInput = {
  /** Wall-clock "HH:mm" in the user's timezone. */
  now: string;
  today: ISODate;
  /** 0 = Sunday … 6 = Saturday, for `today`. */
  weekday: number;
  weekStart: ISODate;
  weekStartsOn: number;
  morningTime: string;
  eveningTime: string;
  weeklyReviewDay: number;
  morningDone: boolean;
  eveningDone: boolean;
  weekReviewed: boolean;
  /** Runs dated today (any state). */
  runsToday: CardRun[];
  custom: CardCustomRoutine[];
};

export type RoutineCard =
  | { kind: "morning" }
  | { kind: "evening" }
  | { kind: "weekly" }
  | { kind: "custom"; id: string; name: string };

/** "08:30:00" → "08:30". */
export const hhmm = (time: string) => time.slice(0, 5);

/** The date of the review day inside the week starting at `weekStart`. */
export function reviewDateOf(weekStart: ISODate, weekStartsOn: number, reviewDay: number): ISODate {
  return addDaysISO(weekStart, (reviewDay - weekStartsOn + 7) % 7);
}

export function pickTodayCard(input: CardInput): RoutineCard | null {
  const now = hhmm(input.now);
  const runsFor = (key: string) => input.runsToday.filter((r) => r.routineKey === key);
  const settled = (key: string) => runsFor(key).some((r) => r.completed || r.dismissed);

  const afterEvening = now >= hhmm(input.eveningTime);
  const afterMorning = now >= hhmm(input.morningTime);

  // Evening first: closing the day is the most timely thing once evening comes.
  if (afterEvening && !input.eveningDone && !settled("evening")) return { kind: "evening" };

  if (!input.weekReviewed && !settled("weekly")) {
    const reviewDate = reviewDateOf(input.weekStart, input.weekStartsOn, input.weeklyReviewDay);
    // On the review day after the evening time, or later in the same week if it hasn't happened yet.
    if ((input.today === reviewDate && afterEvening) || input.today > reviewDate) return { kind: "weekly" };
  }

  if (afterMorning && !afterEvening && !input.morningDone && !settled("morning")) return { kind: "morning" };

  const due = input.custom
    .filter((r) => r.active && r.weekdays.includes(input.weekday))
    .filter((r) => !r.time || now >= hhmm(r.time))
    .filter((r) => !settled(r.id))
    .sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
  const first = due[0];
  if (first) return { kind: "custom", id: first.id, name: first.name };

  return null;
}
