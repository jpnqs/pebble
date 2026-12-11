/**
 * Calendar-day helpers. Days are ISO strings ("YYYY-MM-DD") in the user's timezone,
 * matching the `date` columns in the database. Safe on server and client.
 */
import { TZDate } from "@date-fns/tz";
import { addDays, format, parseISO, startOfWeek, type Day } from "date-fns";

export type ISODate = string;

/** Today's calendar day in the given IANA timezone. */
export function todayIn(timezone: string, now: Date = new Date()): ISODate {
  return format(new TZDate(now, timezone), "yyyy-MM-dd");
}

/** Current wall-clock time "HH:mm" in the given timezone. */
export function nowTimeIn(timezone: string, now: Date = new Date()): string {
  return format(new TZDate(now, timezone), "HH:mm");
}

export function addDaysISO(day: ISODate, amount: number): ISODate {
  return format(addDays(parseISO(day), amount), "yyyy-MM-dd");
}

/** First day of the week containing `day`. */
export function weekStartOf(day: ISODate, weekStartsOn: number): ISODate {
  return format(startOfWeek(parseISO(day), { weekStartsOn: weekStartsOn as Day }), "yyyy-MM-dd");
}

/** The 7 days of the week starting at `weekStart`. */
export function weekDays(weekStart: ISODate): ISODate[] {
  return Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i));
}

export function isBefore(a: ISODate, b: ISODate) {
  return a < b; // ISO dates compare lexicographically
}

/** Human label for a day relative to today: "Today", "Tomorrow", "Yesterday", weekday or date. */
export function formatDay(day: ISODate, today: ISODate, labels = { today: "Today", tomorrow: "Tomorrow", yesterday: "Yesterday" }) {
  if (day === today) return labels.today;
  if (day === addDaysISO(today, 1)) return labels.tomorrow;
  if (day === addDaysISO(today, -1)) return labels.yesterday;
  const d = parseISO(day);
  const diff = (d.getTime() - parseISO(today).getTime()) / 86_400_000;
  if (diff > 0 && diff < 7) return format(d, "EEEE");
  return format(d, d.getFullYear() === parseISO(today).getFullYear() ? "EEE, d MMM" : "d MMM yyyy");
}

/** [start, end) instants of a calendar day in the given timezone, for timestamp comparisons. */
export function dayBoundsIn(day: ISODate, timezone: string): [Date, Date] {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const start = new TZDate(y, m - 1, d, timezone);
  const end = new TZDate(y, m - 1, d + 1, timezone);
  return [new Date(start.getTime()), new Date(end.getTime())];
}

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** English weekday name of an ISO day (for prompts, not UI). */
export function weekdayName(day: ISODate) {
  return WEEKDAY_NAMES[new Date(`${day}T12:00:00Z`).getUTCDay()]!;
}
