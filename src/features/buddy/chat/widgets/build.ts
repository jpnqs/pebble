/**
 * Pure builders for chat widget data: take rows that were already fetched and shape them into the
 * small snapshots in `types.ts`. No database, no clock; tested in build.test.ts.
 */
import { addDaysISO, weekdayName, type ISODate } from "@/lib/dates";
import { shortId } from "../lib";
import type { ProjectOne, TaskRow, Widget, WidgetData } from "./types";

export const TASK_ROWS = 15;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const days = (from: ISODate, n: number) => Array.from({ length: n }, (_, i) => addDaysISO(from, i));

export function buildTasks(rows: TaskRow[], total = rows.length): Extract<WidgetData, { kind: "tasks" }> {
  return { kind: "tasks", rows: rows.slice(0, TASK_ROWS), total };
}

/** Seven days from `weekStart`: open top-level tasks per day and their estimated minutes. */
export function buildWeekLoad(
  weekStart: ISODate,
  open: { scheduledDate: string | null; estimateMin: number | null }[],
  extra: { overdue: number; unscheduled: number },
): Extract<WidgetData, { kind: "week_load" }> {
  const result = days(weekStart, 7).map((date) => {
    const that = open.filter((t) => t.scheduledDate === date);
    return { date, count: that.length, minutes: sum(that.map((t) => t.estimateMin ?? 0)) };
  });
  return { kind: "week_load", days: result, overdue: extra.overdue, unscheduled: extra.unscheduled };
}

/** The last `length` days ending `today` (missing days are 0), plus the period right before it. */
function periods<T extends { date: ISODate }>(today: ISODate, length: number, rows: T[], value: (r: T) => number) {
  const start = addDaysISO(today, -(length - 1));
  const prevStart = addDaysISO(start, -length);
  const by = new Map<ISODate, number>();
  for (const r of rows) by.set(r.date, (by.get(r.date) ?? 0) + value(r));
  const current = days(start, length).map((date) => ({ date, value: by.get(date) ?? 0 }));
  const previous = days(prevStart, length).map((date) => by.get(date) ?? 0);
  return { current, total: sum(current.map((d) => d.value)), previousTotal: sum(previous) };
}

export function buildDone(today: ISODate, length: number, rows: { date: ISODate; count: number }[]): Extract<WidgetData, { kind: "done" }> {
  const p = periods(today, length, rows, (r) => r.count);
  return { kind: "done", days: p.current.map((d) => ({ date: d.date, count: d.value })), total: p.total, previousTotal: p.previousTotal };
}

export function buildFocus(
  today: ISODate,
  length: number,
  rows: { date: ISODate; minutes: number; sessions: number }[],
): Extract<WidgetData, { kind: "focus" }> {
  const p = periods(today, length, rows, (r) => r.minutes);
  const start = addDaysISO(today, -(length - 1));
  const sessions = sum(rows.filter((r) => r.date >= start && r.date <= today).map((r) => r.sessions));
  return {
    kind: "focus",
    days: p.current.map((d) => ({ date: d.date, minutes: d.value })),
    total: p.total,
    previousTotal: p.previousTotal,
    sessions,
  };
}

type ProjectTask = { status: "open" | "done" | "cancelled"; scheduledDate: string | null; scheduledWeek: string | null };

/** How one project's tasks split up by when they're planned. */
export function projectBreakdown(
  project: { id: string; name: string },
  tasks: ProjectTask[],
  ctx: { today: ISODate; weekStart: ISODate },
): ProjectOne {
  const weekEnd = addDaysISO(ctx.weekStart, 6);
  const open = tasks.filter((t) => t.status === "open");
  const planned = (t: ProjectTask) => t.scheduledDate;
  return {
    id: project.id,
    name: project.name,
    done: tasks.filter((t) => t.status === "done").length,
    open: open.length,
    overdue: open.filter((t) => planned(t) && t.scheduledDate! < ctx.today).length,
    today: open.filter((t) => t.scheduledDate === ctx.today).length,
    thisWeek: open.filter((t) => t.scheduledDate && t.scheduledDate > ctx.today && t.scheduledDate <= weekEnd).length,
    later: open.filter((t) => t.scheduledDate && t.scheduledDate > weekEnd).length,
    unscheduled: open.filter((t) => !t.scheduledDate).length,
  };
}

export function buildProjectOne(one: ProjectOne | null): Extract<WidgetData, { kind: "projects" }> {
  return { kind: "projects", one, list: [] };
}

/** Active projects, most open tasks first, at most 8. */
export function buildProjectList(
  rows: { id: string; name: string; done: number; open: number }[],
): Extract<WidgetData, { kind: "projects" }> {
  const list = [...rows].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name)).slice(0, 8);
  return { kind: "projects", one: null, list };
}

/** Waiting-on rows, oldest first, at most 10. */
export function buildWaiting(
  rows: { taskId: string; title: string; person: string; since: ISODate }[],
): Extract<WidgetData, { kind: "waiting" }> {
  return { kind: "waiting", rows: [...rows].sort((a, b) => a.since.localeCompare(b.since)).slice(0, 10) };
}

/** Tasks carried over at least twice, most carried first, at most 8. */
export function buildSlipping(
  rows: { taskId: string; title: string; carryCount: number }[],
): Extract<WidgetData, { kind: "slipping" }> {
  return { kind: "slipping", rows: rows.filter((r) => r.carryCount >= 2).sort((a, b) => b.carryCount - a.carryCount).slice(0, 8) };
}

export function buildMood(
  today: ISODate,
  length: number,
  logs: { date: ISODate; mood: number | null; tags: string[] | null }[],
): Extract<WidgetData, { kind: "mood" }> {
  const start = addDaysISO(today, -(length - 1));
  const inRange = logs.filter((l) => l.date >= start && l.date <= today);
  const moods = new Map(inRange.map((l) => [l.date, l.mood] as const));
  const result = days(start, length).map((date) => ({ date, mood: moods.get(date) ?? null }));
  const values = result.map((d) => d.mood).filter((m): m is number => m != null);
  const counts = new Map<string, number>();
  for (const l of inRange) for (const tag of l.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const tags = [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)).slice(0, 5);
  return { kind: "mood", days: result, average: values.length ? Math.round((sum(values) / values.length) * 10) / 10 : null, tags };
}

// ── What Claude hears back ───────────────────────────────────────────────────

const hours = (min: number) => (min >= 60 ? `~${Math.round(min / 60)}h` : `${min}m`);
const avg = (values: number[]) => (values.length ? sum(values) / values.length : null);

/** The one short line Claude gets after a widget was shown. Mood is only described when shared. */
export function summarize(widget: Widget, opts: { shareMood: boolean }): string {
  const d = widget.data;
  switch (d.kind) {
    case "tasks": {
      const first = d.rows.slice(0, 3).map((r) => `${shortId(r.id)} ${r.title.length > 40 ? `${r.title.slice(0, 40)}…` : r.title}`);
      return `shown tasks (${widget.spec.kind === "tasks" ? widget.spec.view : ""}): ${d.total}${first.length ? `, e.g. ${first.join("; ")}` : ""}`;
    }
    case "week_load": {
      const total = sum(d.days.map((x) => x.count));
      const minutes = sum(d.days.map((x) => x.minutes));
      const busiest = [...d.days].sort((a, b) => b.count - a.count)[0];
      const parts = [`${total} open`, minutes > 0 && hours(minutes)].filter(Boolean).join(", ");
      const peak = busiest && busiest.count > 0 ? `, busiest ${weekdayName(busiest.date).slice(0, 3)} ${busiest.date} (${busiest.count})` : "";
      return `shown week_load: ${parts}${peak}, ${d.overdue} overdue`;
    }
    case "done":
      return `shown done: ${d.total} in ${d.days.length} days (before: ${d.previousTotal})`;
    case "focus":
      return `shown focus: ${hours(d.total)} in ${d.days.length} days, ${d.sessions} sessions (before: ${hours(d.previousTotal)})`;
    case "projects":
      return d.one
        ? `shown project ${d.one.name}: ${d.one.open} open, ${d.one.done} done, ${d.one.overdue} overdue`
        : `shown ${d.list.length} projects: ${d.list.slice(0, 4).map((p) => `${p.name} (${p.open})`).join(", ")}`;
    case "waiting":
      return `shown waiting: ${d.rows.length}${d.rows[0] ? `, oldest ${d.rows[0].person} since ${d.rows[0].since}` : ""}`;
    case "slipping":
      return `shown slipping: ${d.rows.length}${d.rows[0] ? `, most carried "${d.rows[0].title.slice(0, 40)}" (${d.rows[0].carryCount}x)` : ""}`;
    case "mood": {
      if (!opts.shareMood) return "shown mood chart (values not shared)";
      const values = d.days.map((x) => x.mood).filter((m): m is number => m != null);
      if (d.average == null) return "shown mood chart: no check-ins";
      const half = Math.floor(values.length / 2);
      const [a, b] = [avg(values.slice(0, half)), avg(values.slice(half))];
      const trend = a == null || b == null ? "flat" : b - a >= 0.5 ? "up" : a - b >= 0.5 ? "down" : "flat";
      return `shown mood chart: average ${d.average} over ${values.length} check-ins, trend ${trend}`;
    }
  }
}
