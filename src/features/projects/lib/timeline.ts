/**
 * Pure rules of a project's timeline (Gantt chart): day arithmetic, the date <-> x mapping for both
 * zooms, fitting the visible range, resizing, keyboard nudges, finish-to-start dependencies (cycle
 * check, pushing dependents along) and progress. No React, no database: tested in timeline.test.ts.
 *
 * Days are ISO strings ("YYYY-MM-DD") in the user's timezone; a phase covers its start and end day
 * (inclusive), so a one-day phase has `startDate === endDate`.
 */

export type ISODate = string;
export type Zoom = "weeks" | "months";
export const ZOOMS: readonly Zoom[] = ["weeks", "months"];

export type TimelinePhase = {
  id: string;
  name: string;
  startDate: ISODate;
  endDate: ISODate;
  color: string;
  position: number;
};
export type TimelineMilestone = { id: string; name: string; date: ISODate; phaseId: string | null };
/** `phaseId` starts after `dependsOnId` ends. */
export type TimelineDependency = { phaseId: string; dependsOnId: string };
export type TimelineTask = {
  id: string;
  title: string;
  phaseId: string;
  status: "open" | "done" | "cancelled";
  scheduledDate: ISODate | null;
  dueDate: ISODate | null;
};
export type TimelineModel = {
  phases: TimelinePhase[];
  milestones: TimelineMilestone[];
  dependencies: TimelineDependency[];
};
/** New dates for the things a change touched (what the server writes and what an undo restores from). */
export type TimelineChange = {
  phases: { id: string; startDate: ISODate; endDate: ISODate }[];
  milestones: { id: string; date: ISODate }[];
};

export const MAX_PHASES = 60;
export const MAX_MILESTONES = 100;
/** Earliest and latest day a plan may use (keeps drags and typos from producing absurd ranges). */
export const MIN_DAY: ISODate = "2000-01-01";
export const MAX_DAY: ISODate = "2100-12-31";

// ── Days ─────────────────────────────────────────────────────────────────────

const DAY_MS = 86_400_000;

export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Days since 1970-01-01 (UTC, so no daylight-saving surprises). */
export function dayNumber(day: ISODate): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function fromDayNumber(n: number): ISODate {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(day: ISODate, amount: number): ISODate {
  return fromDayNumber(dayNumber(day) + amount);
}

/** Whole days from `a` to `b` (negative when `b` is earlier). */
export function diffDays(a: ISODate, b: ISODate): number {
  return dayNumber(b) - dayNumber(a);
}

/** Number of days a range covers, both ends included. */
export function spanDays(start: ISODate, end: ISODate): number {
  return diffDays(start, end) + 1;
}

export function clampDay(day: ISODate): ISODate {
  return day < MIN_DAY ? MIN_DAY : day > MAX_DAY ? MAX_DAY : day;
}

/** Weekday, 0 = Sunday. */
function weekday(day: ISODate): number {
  return new Date(dayNumber(day) * DAY_MS).getUTCDay();
}

export function weekStart(day: ISODate, weekStartsOn: number): ISODate {
  return addDays(day, -((weekday(day) - weekStartsOn + 7) % 7));
}

export function monthStart(day: ISODate): ISODate {
  return `${day.slice(0, 7)}-01`;
}

export function monthEnd(day: ISODate): ISODate {
  const [y, m] = day.split("-").map(Number) as [number, number];
  return fromDayNumber(Math.round(Date.UTC(y, m, 1) / DAY_MS) - 1);
}

// ── Ranges, resizing, keyboard ───────────────────────────────────────────────

export type DayRange = { startDate: ISODate; endDate: ISODate };

/** Keeps a range inside the allowed days and its end on or after its start (the earlier edge wins). */
export function normalizeRange(range: DayRange): DayRange {
  const startDate = clampDay(range.startDate);
  const endDate = clampDay(range.endDate);
  return endDate < startDate ? { startDate, endDate: startDate } : { startDate, endDate };
}

export function moveRange(range: DayRange, days: number): DayRange {
  return normalizeRange({ startDate: addDays(range.startDate, days), endDate: addDays(range.endDate, days) });
}

/** Moves one edge to `day`; the range never turns around (a 1-day phase is the minimum). */
export function resizeRange(range: DayRange, edge: "start" | "end", day: ISODate): DayRange {
  const to = clampDay(day);
  return edge === "start"
    ? { startDate: to > range.endDate ? range.endDate : to, endDate: range.endDate }
    : { startDate: range.startDate, endDate: to < range.startDate ? range.startDate : to };
}

export type Nudge = "move-day" | "move-week" | "resize-day" | "resize-week";

/** What a key press does to a phase: `←/→` a day, `Shift` a week, `Alt` changes the end instead of moving. */
export function nudgeKeys(e: { shiftKey: boolean; altKey: boolean }, dir: 1 | -1): { mode: "move" | "resize"; days: number } {
  return { mode: e.altKey ? "resize" : "move", days: dir * (e.shiftKey ? 7 : 1) };
}

export function nudgeRange(range: DayRange, mode: "move" | "resize", days: number): DayRange {
  return mode === "move" ? moveRange(range, days) : resizeRange(range, "end", addDays(range.endDate, days));
}

// ── Dependencies ─────────────────────────────────────────────────────────────

/** Phases `id` depends on directly. */
function predecessors(deps: readonly TimelineDependency[], id: string): string[] {
  return deps.filter((d) => d.phaseId === id).map((d) => d.dependsOnId);
}

/** Phases that start after `id` (directly and through chains of dependencies). */
export function descendantsOf(deps: readonly TimelineDependency[], id: string): Set<string> {
  const found = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const current = queue.pop()!;
    for (const d of deps) {
      if (d.dependsOnId === current && !found.has(d.phaseId) && d.phaseId !== id) {
        found.add(d.phaseId);
        queue.push(d.phaseId);
      }
    }
  }
  return found;
}

/** Would "`phaseId` starts after `dependsOnId`" close a loop (or point at itself)? */
export function wouldCycle(deps: readonly TimelineDependency[], phaseId: string, dependsOnId: string): boolean {
  if (phaseId === dependsOnId) return true;
  // A loop closes when `dependsOnId` already comes after `phaseId`.
  return descendantsOf(deps, phaseId).has(dependsOnId);
}

export type DependencyVerdict = { ok: true } | { ok: false; reason: "self" | "cycle" | "duplicate" };

export function checkDependency(deps: readonly TimelineDependency[], phaseId: string, dependsOnId: string): DependencyVerdict {
  if (phaseId === dependsOnId) return { ok: false, reason: "self" };
  if (deps.some((d) => d.phaseId === phaseId && d.dependsOnId === dependsOnId)) return { ok: false, reason: "duplicate" };
  if (wouldCycle(deps, phaseId, dependsOnId)) return { ok: false, reason: "cycle" };
  return { ok: true };
}

/** Phases in an order where every phase comes after the ones it depends on (only those in `ids`). */
function topoOrder(deps: readonly TimelineDependency[], ids: Set<string>): string[] {
  const remaining = new Set(ids);
  const order: string[] = [];
  while (remaining.size) {
    const ready = [...remaining].filter((id) => predecessors(deps, id).every((p) => !remaining.has(p)));
    if (ready.length === 0) break; // a loop (never stored): leave the rest untouched
    for (const id of ready) {
      order.push(id);
      remaining.delete(id);
    }
  }
  return order;
}

type Ranges = Map<string, DayRange>;

function rangesOf(model: TimelineModel): Ranges {
  return new Map(model.phases.map((p) => [p.id, { startDate: p.startDate, endDate: p.endDate }]));
}

/**
 * Pushes everything that starts after `fromId` far enough that each phase again starts after the
 * phases it depends on (the minimum needed; never pulls anything earlier). Milestones of a pushed
 * phase move with it. Mutates `ranges` and `milestoneDates`.
 */
function propagate(
  model: TimelineModel,
  fromId: string,
  ranges: Ranges,
  milestoneDates: Map<string, ISODate>,
) {
  const downstream = descendantsOf(model.dependencies, fromId);
  for (const id of topoOrder(model.dependencies, downstream)) {
    const own = ranges.get(id);
    if (!own) continue;
    let earliest = own.startDate;
    for (const p of predecessors(model.dependencies, id)) {
      const before = ranges.get(p);
      if (before && addDays(before.endDate, 1) > earliest) earliest = addDays(before.endDate, 1);
    }
    const by = diffDays(own.startDate, earliest);
    if (by <= 0) continue;
    ranges.set(id, { startDate: earliest, endDate: addDays(own.endDate, by) });
    for (const m of model.milestones) {
      if (m.phaseId === id) milestoneDates.set(m.id, addDays(milestoneDates.get(m.id) ?? m.date, by));
    }
  }
}

function collect(model: TimelineModel, ranges: Ranges, milestoneDates: Map<string, ISODate>): TimelineChange {
  return {
    phases: model.phases
      .filter((p) => {
        const r = ranges.get(p.id)!;
        return r.startDate !== p.startDate || r.endDate !== p.endDate;
      })
      .map((p) => ({ id: p.id, ...ranges.get(p.id)! })),
    milestones: model.milestones.filter((m) => (milestoneDates.get(m.id) ?? m.date) !== m.date).map((m) => ({
      id: m.id,
      date: milestoneDates.get(m.id)!,
    })),
  };
}

/**
 * Sets a phase to new dates and pushes its dependents along. When the phase keeps its length it is
 * a move and its own milestones come along; resizing leaves them where they are. Returns every
 * phase and milestone whose dates change (empty when nothing does), or null for an unknown phase.
 */
export function planPhaseChange(model: TimelineModel, phaseId: string, next: DayRange): TimelineChange | null {
  const phase = model.phases.find((p) => p.id === phaseId);
  if (!phase) return null;
  const to = normalizeRange(next);
  const ranges = rangesOf(model);
  const milestoneDates = new Map<string, ISODate>();
  ranges.set(phaseId, to);
  const sameLength = spanDays(to.startDate, to.endDate) === spanDays(phase.startDate, phase.endDate);
  const by = diffDays(phase.startDate, to.startDate);
  if (sameLength && by !== 0) {
    for (const m of model.milestones) if (m.phaseId === phaseId) milestoneDates.set(m.id, clampDay(addDays(m.date, by)));
  }
  propagate(model, phaseId, ranges, milestoneDates);
  return collect(model, ranges, milestoneDates);
}

/** What adding "`phaseId` starts after `dependsOnId`" pushes (a phase that now starts too early moves). */
export function planDependency(model: TimelineModel, phaseId: string, dependsOnId: string): TimelineChange {
  const withDep: TimelineModel = {
    ...model,
    dependencies: [...model.dependencies, { phaseId, dependsOnId }],
  };
  const ranges = rangesOf(withDep);
  const milestoneDates = new Map<string, ISODate>();
  propagate(withDep, dependsOnId, ranges, milestoneDates);
  return collect(withDep, ranges, milestoneDates);
}

/** Applies a change to a model (optimistic UI). */
export function applyChange<M extends TimelineModel>(model: M, change: TimelineChange): M {
  const phases = new Map(change.phases.map((p) => [p.id, p]));
  const milestones = new Map(change.milestones.map((m) => [m.id, m]));
  return {
    ...model,
    phases: model.phases.map((p) => {
      const c = phases.get(p.id);
      return c ? { ...p, startDate: c.startDate, endDate: c.endDate } : p;
    }),
    milestones: model.milestones.map((m) => {
      const c = milestones.get(m.id);
      return c ? { ...m, date: c.date } : m;
    }),
  };
}

/** The change that puts everything `change` touched back to how `model` has it (for undo). */
export function invertChange(model: TimelineModel, change: TimelineChange): TimelineChange {
  return {
    phases: change.phases.flatMap((c) => {
      const p = model.phases.find((x) => x.id === c.id);
      return p ? [{ id: p.id, startDate: p.startDate, endDate: p.endDate }] : [];
    }),
    milestones: change.milestones.flatMap((c) => {
      const m = model.milestones.find((x) => x.id === c.id);
      return m ? [{ id: m.id, date: m.date }] : [];
    }),
  };
}

// ── Progress and tasks ───────────────────────────────────────────────────────

export type PhaseProgress = { done: number; total: number; ratio: number };

/** Done / all tasks of a phase (cancelled ones don't count). */
export function phaseProgress(tasks: readonly Pick<TimelineTask, "status">[]): PhaseProgress {
  const counted = tasks.filter((t) => t.status !== "cancelled");
  const done = counted.filter((t) => t.status === "done").length;
  return { done, total: counted.length, ratio: counted.length === 0 ? 0 : done / counted.length };
}

/**
 * Where a task sits on the chart: a bar from planned day to due day, or a dot when only one exists.
 * Null when it has no dates (those are only counted).
 */
export function taskSpan(task: Pick<TimelineTask, "scheduledDate" | "dueDate">): { start: ISODate; end: ISODate; dot: boolean } | null {
  const { scheduledDate: s, dueDate: d } = task;
  if (s && d) return s <= d ? { start: s, end: d, dot: s === d } : { start: d, end: s, dot: false };
  const only = s ?? d;
  return only ? { start: only, end: only, dot: true } : null;
}

// ── Scale ────────────────────────────────────────────────────────────────────

export const PX_PER_DAY: Record<Zoom, number> = { weeks: 28, months: 7 };

export type Scale = { start: ISODate; end: ISODate; zoom: Zoom; pxPerDay: number; days: number; width: number };

export function makeScale(range: { start: ISODate; end: ISODate }, zoom: Zoom): Scale {
  const days = spanDays(range.start, range.end);
  return { ...range, zoom, pxPerDay: PX_PER_DAY[zoom], days, width: days * PX_PER_DAY[zoom] };
}

/** Left edge of a day column. */
export function xOf(scale: Scale, day: ISODate): number {
  return diffDays(scale.start, day) * scale.pxPerDay;
}

/** The day under an x position (left edge of the first column is 0). */
export function dayAt(scale: Scale, x: number): ISODate {
  return addDays(scale.start, Math.floor(x / scale.pxPerDay));
}

/** Whole days a horizontal drag of `dx` pixels covers (rounded to the nearest day). */
export function daysForDrag(scale: Scale, dx: number): number {
  return Math.round(dx / scale.pxPerDay);
}

/**
 * The visible range: everything on the plan (and today when it is near) with some padding, snapped
 * to whole weeks or months and never narrower than about six of them.
 */
export function fitRange(
  items: readonly DayRange[],
  today: ISODate,
  zoom: Zoom,
  weekStartsOn: number,
): { start: ISODate; end: ISODate } {
  let lo: ISODate;
  let hi: ISODate;
  if (items.length === 0) {
    lo = addDays(today, -7);
    hi = addDays(today, 56);
  } else {
    lo = items.reduce((m, i) => (i.startDate < m ? i.startDate : m), items[0]!.startDate);
    hi = items.reduce((m, i) => (i.endDate > m ? i.endDate : m), items[0]!.endDate);
    // Today is part of the picture unless the plan is far away from it.
    const near = zoom === "weeks" ? 60 : 180;
    if (today >= addDays(lo, -near) && today <= addDays(hi, near)) {
      if (today < lo) lo = today;
      if (today > hi) hi = today;
    }
  }
  const padBefore = zoom === "weeks" ? 7 : 14;
  const padAfter = zoom === "weeks" ? 14 : 30;
  lo = clampDay(addDays(lo, -padBefore));
  hi = clampDay(addDays(hi, padAfter));
  const minDays = zoom === "weeks" ? 42 : 180;
  if (spanDays(lo, hi) < minDays) hi = addDays(lo, minDays - 1);
  if (zoom === "weeks") return { start: weekStart(lo, weekStartsOn), end: addDays(weekStart(hi, weekStartsOn), 6) };
  return { start: monthStart(lo), end: monthEnd(hi) };
}

export type HeaderCell = { start: ISODate; days: number };

function cells(
  range: { start: ISODate; end: ISODate },
  next: (day: ISODate) => ISODate,
  first: (day: ISODate) => ISODate = (d) => d,
): HeaderCell[] {
  const out: HeaderCell[] = [];
  let cursor = first(range.start);
  while (cursor <= range.end) {
    const following = next(cursor);
    const from = cursor < range.start ? range.start : cursor;
    const to = addDays(following, -1) > range.end ? range.end : addDays(following, -1);
    out.push({ start: from, days: spanDays(from, to) });
    cursor = following;
  }
  return out;
}

/** The two header rows: months over weeks, or years over months. */
export function headerCells(
  range: { start: ISODate; end: ISODate },
  zoom: Zoom,
  weekStartsOn: number,
): { top: HeaderCell[]; bottom: HeaderCell[] } {
  const nextMonth = (d: ISODate) => addDays(monthEnd(d), 1);
  const nextYear = (d: ISODate) => `${Number(d.slice(0, 4)) + 1}-01-01`;
  if (zoom === "weeks") {
    return {
      top: cells(range, nextMonth, monthStart),
      bottom: cells(range, (d) => addDays(d, 7), (d) => weekStart(d, weekStartsOn)),
    };
  }
  return { top: cells(range, nextYear, (d) => `${d.slice(0, 4)}-01-01`), bottom: cells(range, nextMonth, monthStart) };
}

// ── Defaults for new things ──────────────────────────────────────────────────

export const DEFAULT_PHASE_DAYS = 14;

/**
 * A new phase starts after the last one (or today, when the plan is over or the last phase is more
 * than two months away) and lasts two weeks.
 */
export function defaultPhaseRange(phases: readonly Pick<TimelinePhase, "endDate">[], today: ISODate): DayRange {
  const last = phases.reduce<ISODate | null>((m, p) => (m === null || p.endDate > m ? p.endDate : m), null);
  const start = last && last >= today && diffDays(today, last) <= 60 ? addDays(last, 1) : today;
  return normalizeRange({ startDate: start, endDate: addDays(start, DEFAULT_PHASE_DAYS - 1) });
}

export function cleanName(value: string, max = 80): string | null {
  const clean = value.replace(/\s+/g, " ").trim().slice(0, max).trim();
  return clean || null;
}

/** Rows in the chart: by position, then start. */
export function sortPhases<T extends Pick<TimelinePhase, "position" | "startDate" | "id">>(phases: readonly T[]): T[] {
  return [...phases].sort((a, b) => a.position - b.position || a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id));
}

/** The item `step` places after `id` in a list, stopping at the ends (arrow / J / K selection). */
export function stepId(ids: readonly string[], current: string | null, step: 1 | -1): string | null {
  if (ids.length === 0) return null;
  const at = current ? ids.indexOf(current) : -1;
  if (at === -1) return step === 1 ? ids[0]! : ids[ids.length - 1]!;
  return ids[Math.max(0, Math.min(ids.length - 1, at + step))]!;
}
