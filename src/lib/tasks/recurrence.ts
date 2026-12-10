/**
 * Recurring tasks: a task stores an RRULE (RFC 5545, without DTSTART). When it is completed,
 * the next occurrence is created as a fresh task (see `setTaskStatus`).
 */
import type { ISODate } from "@/lib/dates";
import rrulePkg from "rrule";

const { RRule } = rrulePkg;

function toUTCDate(day: ISODate) {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

function toISO(date: Date): ISODate {
  return date.toISOString().slice(0, 10);
}

/**
 * Next occurrence strictly after `after` (usually the later of today and the task's scheduled day),
 * anchored at `anchor` (the task's original scheduled day). Returns null for invalid/finished rules.
 */
export function nextOccurrence(rule: string, anchor: ISODate, after: ISODate): ISODate | null {
  try {
    const options = RRule.parseString(rule.replace(/^RRULE:/i, ""));
    const r = new RRule({ ...options, dtstart: toUTCDate(anchor) });
    const next = r.after(toUTCDate(after), false);
    return next ? toISO(next) : null;
  } catch {
    return null;
  }
}

/** Human summary like "every Monday" (English; used as a hint next to the repeat icon). */
export function describeRule(rule: string): string | null {
  try {
    return RRule.fromString(rule.replace(/^RRULE:/i, "")).toText();
  } catch {
    return null;
  }
}

/** Common presets offered in the UI. */
export const RECURRENCE_PRESETS = {
  daily: "FREQ=DAILY",
  weekdays: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
  weekly: "FREQ=WEEKLY",
  biweekly: "FREQ=WEEKLY;INTERVAL=2",
  monthly: "FREQ=MONTHLY",
} as const;

