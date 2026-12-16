/**
 * Carry-overs: how often a task was moved on after being left over from an earlier day
 * (`tasks.carry_count`). Pure rules shared by the server (`server/tasks/actions.ts`) and the
 * Today view; tested in carry.test.ts.
 *
 * - Moving an open leftover (planned for a day before today) anywhere else counts one carry:
 *   to today, another day, a week, Someday or the Inbox.
 * - Finishing the task ends the chain (back to 0).
 * - Taking a task out of Someday or the Inbox onto a plan is a fresh start (back to 0).
 * - Anything else (editing, moving a task that isn't left over, reordering) keeps the count.
 */
import type { Task } from "@/db/schema";
import type { ISODate } from "@/lib/dates";

type Place = Pick<Task, "list" | "scheduledDate" | "scheduledWeek">;
type CarryTask = Place & Pick<Task, "status" | "carryCount">;

/** The column is a smallint; nobody needs to count further than this. */
export const CARRY_MAX = 99;
/** From this many carries, a leftover quietly offers "Make it smaller?" (it's back a third time). */
export const OFFER_SMALLER_AT = 2;

/** An open task still planned for a day before today. */
export function isLeftover(task: Pick<CarryTask, "status" | "list" | "scheduledDate">, today: ISODate) {
  return task.status === "open" && task.list === "active" && task.scheduledDate !== null && task.scheduledDate < today;
}

function samePlace(a: Place, b: Place) {
  return a.list === b.list && a.scheduledDate === b.scheduledDate && a.scheduledWeek === b.scheduledWeek;
}

/** `carryCount` after moving `current` to the place `next`. */
export function carryAfterMove(current: CarryTask, next: Place, today: ISODate): number {
  if (samePlace(current, next)) return current.carryCount;
  if (isLeftover(current, today)) return Math.min(current.carryCount + 1, CARRY_MAX);
  if ((current.list === "someday" || current.list === "inbox") && next.list === "active") return 0;
  return current.carryCount;
}

/** `carryCount` after a status change: done ends the chain. */
export function carryAfterStatus(current: Pick<CarryTask, "carryCount">, status: Task["status"]): number {
  return status === "done" ? 0 : current.carryCount;
}

/**
 * Whether a leftover offers "Make it smaller?" / "Someday": it was carried at least twice and has
 * no steps yet (once it has some, it already got smaller).
 */
export function offersSmaller(
  task: Pick<CarryTask, "status" | "list" | "scheduledDate" | "carryCount"> & { subtaskCount: number },
  today: ISODate,
) {
  return isLeftover(task, today) && task.carryCount >= OFFER_SMALLER_AT && task.subtaskCount === 0;
}
