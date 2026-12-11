/**
 * Filters over the runner's task pool (server data + optimistic changes), so every step reads
 * the live state: a task moved out of Leftovers leaves that step right away.
 * Pure: unit-tested in pool.test.ts.
 */
import { addDaysISO, type ISODate } from "@/lib/dates";
import type { TaskView } from "@/server/tasks/queries";
import type { StepSnapshot } from "./steps";

type T = Pick<TaskView, "status" | "list" | "scheduledDate" | "scheduledWeek"> & Partial<Pick<TaskView, "people" | "id">>;

export type PoolDates = { today: ISODate; weekStart: ISODate };

export const isOpen = (t: T) => t.status === "open";
export const isInbox = (t: T) => isOpen(t) && t.list === "inbox";
export const isSomeday = (t: T) => isOpen(t) && t.list === "someday";
export const isOnDay = (day: ISODate) => (t: T) => isOpen(t) && t.list === "active" && t.scheduledDate === day;
export const isLeftover = (today: ISODate) => (t: T) =>
  isOpen(t) && t.list === "active" && Boolean(t.scheduledDate && t.scheduledDate < today);

export const nextWeekOf = (weekStart: ISODate) => addDaysISO(weekStart, 7);

/** Next week's tray (no day yet) or unplanned active tasks: what "plan next week" assigns days to. */
export const isPlanCandidate = (weekStart: ISODate) => {
  const next = nextWeekOf(weekStart);
  return (t: T) => isOpen(t) && t.list === "active" && !t.scheduledDate && (t.scheduledWeek === next || !t.scheduledWeek);
};

/** This week's tray: planned for this week, no day yet. The morning offers these for today. */
export const isWeekTray = (weekStart: ISODate) => (t: T) =>
  isOpen(t) && t.list === "active" && !t.scheduledDate && t.scheduledWeek === weekStart;

/** Open task waiting on someone, optionally with a follow-up due by `day`. */
export const isWaiting = (dueBy?: ISODate) => (t: T) =>
  isOpen(t) &&
  (t.people ?? []).some((p) => p.role === "waiting_on" && (!dueBy || (p.followUpDate !== null && p.followUpDate <= dueBy)));

export function snapshotOf(
  tasks: T[],
  dates: PoolDates,
  extra: { activeProjects?: number } = {},
): StepSnapshot {
  const count = (f: (t: T) => boolean) => tasks.filter(f).length;
  return {
    leftovers: count(isLeftover(dates.today)),
    inbox: count(isInbox),
    today: count(isOnDay(dates.today)),
    activeProjects: extra.activeProjects ?? 0,
    waiting: count(isWaiting()),
    someday: count(isSomeday),
    plan: count(isPlanCandidate(dates.weekStart)),
    weekTray: count(isWeekTray(dates.weekStart)),
  };
}

/** Where "later" puts a task in the morning: this week's tray, or next week's on the week's last day. */
export function laterPlace(dates: PoolDates): { kind: "thisWeek" } | { kind: "nextWeek" } {
  return dates.today >= addDaysISO(dates.weekStart, 6) ? { kind: "nextWeek" } : { kind: "thisWeek" };
}

/** The item a one-at-a-time sorter shows: the first live item the user hasn't chosen to leave. */
export function currentItem<X extends { id: string }>(items: X[], left: readonly string[]) {
  const skip = new Set(left);
  const rest = items.filter((x) => !skip.has(x.id));
  return { current: rest[0] ?? null, remaining: rest.length };
}
