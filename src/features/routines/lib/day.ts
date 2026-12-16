/**
 * Which day a routine writes to. Pure: unit-tested in day.test.ts.
 *
 * A routine belongs to the day it was opened on: an evening wrap-up finished at 00:10 still
 * reflects on yesterday, so its notes must not land on the new day (where they would, say, make
 * tomorrow's check-in look answered already). The client sends the day its run opened on; the
 * server accepts it only when it is today or yesterday, so a stale tab can't write further back.
 */
import { addDaysISO, type ISODate } from "@/lib/dates";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The day to write to: `requested` when it is today or yesterday, else today. */
export function routineDay(requested: unknown, today: ISODate): ISODate {
  if (typeof requested !== "string" || !ISO_DAY.test(requested)) return today;
  return requested === today || requested === addDaysISO(today, -1) ? requested : today;
}
