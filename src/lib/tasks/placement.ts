/**
 * Where a task lives (see PLAN.md "Task placement"). Pure functions shared by
 * server actions and optimistic client updates, so both always agree.
 */
import { addDaysISO, weekStartOf, type ISODate } from "@/lib/dates";
import type { Task } from "@/db/schema";

export type Placement =
  | { kind: "inbox" }
  | { kind: "today" }
  | { kind: "tomorrow" }
  | { kind: "date"; date: ISODate }
  | { kind: "thisWeek" }
  | { kind: "nextWeek" }
  | { kind: "week"; weekStart: ISODate }
  | { kind: "anytime" }
  | { kind: "someday" };

export type PlacementContext = { today: ISODate; weekStartsOn: number };

export type PlacementPatch = Pick<Task, "list" | "scheduledDate" | "scheduledWeek" | "scheduledTime" | "focusDate">;

export function placementPatch(p: Placement, ctx: PlacementContext, current?: Partial<Task>): PlacementPatch {
  const day = (date: ISODate): PlacementPatch => ({
    list: "active",
    scheduledDate: date,
    scheduledWeek: null,
    // Keep a start time only when staying on the same day.
    scheduledTime: current?.scheduledDate === date ? (current.scheduledTime ?? null) : null,
    focusDate: current?.focusDate === date ? date : null,
  });
  const week = (weekStart: ISODate): PlacementPatch => ({
    list: "active",
    scheduledDate: null,
    scheduledWeek: weekStart,
    scheduledTime: null,
    focusDate: null,
  });
  const clear = { scheduledDate: null, scheduledWeek: null, scheduledTime: null, focusDate: null };

  switch (p.kind) {
    case "inbox":
      return { list: "inbox", ...clear };
    case "someday":
      return { list: "someday", ...clear };
    case "anytime":
      return { list: "active", ...clear };
    case "today":
      return day(ctx.today);
    case "tomorrow":
      return day(addDaysISO(ctx.today, 1));
    case "date":
      return day(p.date);
    case "thisWeek":
      return week(weekStartOf(ctx.today, ctx.weekStartsOn));
    case "nextWeek":
      return week(addDaysISO(weekStartOf(ctx.today, ctx.weekStartsOn), 7));
    case "week":
      return week(p.weekStart);
  }
}

/** Which planning place a task currently shows up in. */
export function whereIs(task: Pick<Task, "list" | "scheduledDate" | "scheduledWeek">, ctx: PlacementContext) {
  if (task.list === "inbox") return "inbox" as const;
  if (task.list === "someday") return "someday" as const;
  if (task.scheduledDate) {
    if (task.scheduledDate === ctx.today) return "today" as const;
    if (task.scheduledDate < ctx.today) return "overdue" as const;
    return "scheduled" as const;
  }
  if (task.scheduledWeek) return "week" as const;
  return "anytime" as const;
}

export const MAX_FOCUS = 3;

/**
 * The day for "D then 1–7": weekday `n` of this week (1 = the user's first day of the week), or of
 * next week when that day has already passed. Today itself counts as this week.
 */
export function weekdayDate(n: number, ctx: PlacementContext): ISODate {
  const day = addDaysISO(weekStartOf(ctx.today, ctx.weekStartsOn), Math.min(Math.max(Math.trunc(n), 1), 7) - 1);
  return day < ctx.today ? addDaysISO(day, 7) : day;
}
