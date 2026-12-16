/**
 * Someday check-ins: a task parked in Someday and untouched for a long time gets a quiet
 * "Still want this?" (Keep / Let go). Pure, tested in stale.test.ts.
 */
import { differenceInCalendarDays, parseISO } from "date-fns";
import type { ISODate } from "@/lib/dates";
import type { TaskView } from "./model";

/** Days without a change before Someday asks. */
export const STALE_DAYS = 60;

/** Whole days since the task last changed (never negative). */
export function daysUntouched(updatedAt: Date | string, today: ISODate) {
  return Math.max(0, differenceInCalendarDays(parseISO(today), new Date(updatedAt)));
}

/** An open Someday task nobody touched for `STALE_DAYS` or more. */
export function asksStillWanted(task: Pick<TaskView, "list" | "status" | "updatedAt">, today: ISODate) {
  return task.list === "someday" && task.status === "open" && daysUntouched(task.updatedAt, today) >= STALE_DAYS;
}
