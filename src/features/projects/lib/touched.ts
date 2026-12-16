/**
 * Pure "last touched" for the projects overview: the latest day anything happened on a project
 * (tasks finished or edited, decisions, meetings). Only shown once it has been quiet for a while,
 * and worded as plain information. No React: unit-tested in touched.test.ts.
 */
import { differenceInCalendarDays, parseISO } from "date-fns";
import type { ISODate } from "@/lib/dates";

/** Below this many quiet days the overview says nothing. */
export const QUIET_AFTER_DAYS = 7;

/** The latest of these ISO days (nulls ignored). */
export function latestDay(days: (ISODate | null | undefined)[]): ISODate | null {
  let latest: ISODate | null = null;
  for (const d of days) if (d && (!latest || d > latest)) latest = d;
  return latest;
}

/** Days since the project was last touched, or null when that's recent (or never, or in the future). */
export function quietDays(days: (ISODate | null | undefined)[], today: ISODate): number | null {
  const latest = latestDay(days);
  if (!latest) return null;
  const quiet = differenceInCalendarDays(parseISO(today), parseISO(latest));
  return quiet >= QUIET_AFTER_DAYS ? quiet : null;
}
