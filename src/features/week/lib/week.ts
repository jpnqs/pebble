/**
 * Pure week-view logic: which week to show, range labels, capacity sums, drop targets and
 * keyboard-drag targeting. No React, no server imports: unit-tested in week.test.ts.
 */
import { format, isValid, parseISO } from "date-fns";
import { addDaysISO, weekDays, weekStartOf, type ISODate } from "@/lib/dates";
import type { Placement } from "@/lib/tasks/placement";

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Relative tokens accepted in `?week=` (used by palette commands that don't know the current week). */
export const WEEK_TOKENS = { next: 7, prev: -7 } as const;

/**
 * The first day of the week to show for a `?week=` value: any ISO day snaps to its week start,
 * `next` / `prev` are relative to this week, anything else falls back to this week.
 */
export function resolveWeekStart(param: string | string[] | undefined, today: ISODate, weekStartsOn: number): ISODate {
  const thisWeek = weekStartOf(today, weekStartsOn);
  const value = Array.isArray(param) ? param[0] : param;
  if (!value) return thisWeek;
  if (value in WEEK_TOKENS) return addDaysISO(thisWeek, WEEK_TOKENS[value as keyof typeof WEEK_TOKENS]);
  if (!ISO_RE.test(value) || !isValid(parseISO(value))) return thisWeek;
  return weekStartOf(value, weekStartsOn);
}

/** `/week` for this week, `/week?week=YYYY-MM-DD` for any other. */
export function weekHref(weekStart: ISODate, thisWeekStart: ISODate) {
  return weekStart === thisWeekStart ? "/week" : `/week?week=${weekStart}`;
}

/** "8–14 December", "29 December – 4 January", "29 Dec 2026 – 4 Jan 2027". */
export function formatWeekRange(weekStart: ISODate) {
  const start = parseISO(weekStart);
  const end = parseISO(addDaysISO(weekStart, 6));
  if (start.getFullYear() !== end.getFullYear()) return `${format(start, "d MMM yyyy")} – ${format(end, "d MMM yyyy")}`;
  if (start.getMonth() !== end.getMonth()) return `${format(start, "d MMMM")} – ${format(end, "d MMMM")}`;
  return `${format(start, "d")}–${format(end, "d MMMM")}`;
}

export type WeekDayInfo = { date: ISODate; isToday: boolean; isPast: boolean };

export function weekDayInfo(weekStart: ISODate, today: ISODate): WeekDayInfo[] {
  return weekDays(weekStart).map((date) => ({ date, isToday: date === today, isPast: date < today }));
}

/**
 * Grid columns for the seven day columns. Past days shrink (empty ones to just their label) so
 * today and the days ahead get room for their titles; today gets a little extra. A past day with
 * tasks keeps enough width for a truncated title, never so narrow that words break mid-way
 * (6 × 7 rem still leaves today room on a Sunday when the week starts on Monday).
 */
export function weekColumns(days: WeekDayInfo[], hasTasks: (date: ISODate) => boolean) {
  return days
    .map((d) =>
      d.isPast
        ? hasTasks(d.date)
          ? "minmax(7rem,0.6fr)"
          : "minmax(3.75rem,0.3fr)"
        : d.isToday
          ? "minmax(0,1.25fr)"
          : "minmax(0,1fr)",
    )
    .join(" ");
}

/** Whether `today` falls in the week starting at `weekStart`. */
export function containsDay(weekStart: ISODate, day: ISODate) {
  return day >= weekStart && day <= addDaysISO(weekStart, 6);
}

type Estimated = { estimateMin: number | null; scheduledDate: string | null };

/** Minutes estimated per day (only days that have tasks appear). */
export function estimatesByDay(tasks: Estimated[]) {
  const out = new Map<string, number>();
  for (const t of tasks) {
    if (!t.scheduledDate) continue;
    out.set(t.scheduledDate, (out.get(t.scheduledDate) ?? 0) + (t.estimateMin ?? 0));
  }
  return out;
}

/** Fill level for a capacity bar: 0..1 plus whether it overflows. */
export function capacityLevel(plannedMin: number, capacityMin: number) {
  if (capacityMin <= 0) return { ratio: plannedMin > 0 ? 1 : 0, over: plannedMin > 0 };
  return { ratio: Math.min(plannedMin / capacityMin, 1), over: plannedMin > capacityMin };
}

/** Working days a week is measured against (the summary compares to 5× daily capacity). */
export const WEEK_CAPACITY_DAYS = 5;

// ── Drop targets ─────────────────────────────────────────────────────────────

export type DropTarget = { kind: "day"; date: ISODate } | { kind: "week"; weekStart: ISODate } | { kind: "inbox" };

export function dropId(target: DropTarget) {
  if (target.kind === "day") return `day:${target.date}`;
  if (target.kind === "week") return `week:${target.weekStart}`;
  return "inbox";
}

export function parseDropId(id: string | number | null | undefined): DropTarget | null {
  if (typeof id !== "string") return null;
  if (id === "inbox") return { kind: "inbox" };
  const [kind, value] = id.split(":");
  if (!value || !ISO_RE.test(value)) return null;
  if (kind === "day") return { kind: "day", date: value };
  if (kind === "week") return { kind: "week", weekStart: value };
  return null;
}

export function placementFor(target: DropTarget): Placement {
  if (target.kind === "day") return { kind: "date", date: target.date };
  if (target.kind === "week") return { kind: "week", weekStart: target.weekStart };
  return { kind: "inbox" };
}

/** True when dropping the task on the target would not change where it lives. */
export function isSamePlace(
  task: { list: string; scheduledDate: string | null; scheduledWeek: string | null },
  target: DropTarget,
) {
  if (target.kind === "inbox") return task.list === "inbox";
  if (task.list !== "active") return false;
  if (target.kind === "day") return task.scheduledDate === target.date;
  return !task.scheduledDate && task.scheduledWeek === target.weekStart;
}

// ── Keyboard dragging ────────────────────────────────────────────────────────

export type Box = { left: number; top: number; width: number; height: number };
export type Direction = "left" | "right" | "up" | "down";

const center = (b: Box) => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 });

/**
 * The nearest box in a direction from `from` (by center), preferring boxes that overlap on the
 * other axis (so ←/→ walks along the day columns and ↑/↓ jumps between rows like tray ↔ days).
 */
export function nearestInDirection<K>(from: Box, boxes: { key: K; box: Box }[], dir: Direction): K | null {
  const c = center(from);
  const horizontal = dir === "left" || dir === "right";
  let best: { key: K; score: number } | null = null;
  for (const { key, box } of boxes) {
    const o = center(box);
    const dx = o.x - c.x;
    const dy = o.y - c.y;
    const along = horizontal ? dx : dy;
    if (dir === "left" || dir === "up" ? along >= -1 : along <= 1) continue;
    const overlaps = horizontal
      ? box.top < from.top + from.height && box.top + box.height > from.top
      : box.left < from.left + from.width && box.left + box.width > from.left;
    const across = horizontal ? Math.abs(dy) : Math.abs(dx);
    const score = Math.abs(along) + across * (overlaps ? 0.25 : 2);
    if (!best || score < best.score) best = { key, score };
  }
  return best?.key ?? null;
}
