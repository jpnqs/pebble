/**
 * Pure rules of a project's timeline (Gantt chart): day arithmetic, the date <-> x mapping for every
 * zoom level, fitting the visible range, resizing, keyboard nudges, finish-to-start dependencies (cycle
 * check, pushing dependents along) and progress. No React, no database: tested in timeline.test.ts.
 *
 * Days are ISO strings ("YYYY-MM-DD") in the user's timezone; a phase covers its start and end day
 * (inclusive), so a one-day phase has `startDate === endDate`.
 */

export type ISODate = string;
/** How fine the header and grid are. */
export type Detail = "days" | "weeks" | "months" | "quarters" | "years";
/** What the user picks: a fixed level, or "fit" (the whole plan in the space there is). */
export type Zoom = Detail | "fit";
/** Fine to coarse. */
export const DETAILS: readonly Detail[] = ["days", "weeks", "months", "quarters", "years"];
export const ZOOMS: readonly Zoom[] = [...DETAILS, "fit"];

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

/** Quarter of a day, 1-4. */
export function quarterOf(day: ISODate): number {
  return Math.ceil(Number(day.slice(5, 7)) / 3);
}

export function quarterStart(day: ISODate): ISODate {
  return `${day.slice(0, 4)}-${String(quarterOf(day) * 3 - 2).padStart(2, "0")}-01`;
}

function nextQuarter(day: ISODate): ISODate {
  return addDays(monthEnd(`${day.slice(0, 4)}-${String(quarterOf(day) * 3).padStart(2, "0")}-01`), 1);
}

export function isWeekend(day: ISODate): boolean {
  return weekday(day) % 6 === 0;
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

export const PX_PER_DAY: Record<Detail, number> = { days: 44, weeks: 28, months: 7, quarters: 2.4, years: 0.6 };

export type Scale = { start: ISODate; end: ISODate; zoom: Detail; pxPerDay: number; days: number; width: number };

export function makeScale(range: { start: ISODate; end: ISODate }, zoom: Detail, pxPerDay = PX_PER_DAY[zoom]): Scale {
  const days = spanDays(range.start, range.end);
  return { ...range, zoom, pxPerDay, days, width: days * pxPerDay };
}

/** The finest header whose labels still have room at this width per day. */
export function detailFor(pxPerDay: number): Detail {
  if (pxPerDay >= 24) return "days";
  if (pxPerDay * 7 >= 56) return "weeks";
  if (pxPerDay * 30 >= 40) return "months";
  return "years";
}

/** Extends a range to the right until it fills `width` pixels, so a short plan leaves no empty strip. */
export function fillRange(range: { start: ISODate; end: ISODate }, pxPerDay: number, width: number): { start: ISODate; end: ISODate } {
  const missing = Math.ceil(width / pxPerDay) - spanDays(range.start, range.end);
  return missing > 0 ? { start: range.start, end: clampDay(addDays(range.end, missing)) } : range;
}

/**
 * The scale for a zoom level in a chart `width` pixels wide (0 while unknown). "fit" squeezes the
 * whole plan into the width; every other level keeps its size and scrolls.
 */
export function scaleFor(
  items: readonly DayRange[],
  today: ISODate,
  zoom: Zoom,
  weekStartsOn: number,
  width: number,
): Scale {
  if (zoom !== "fit") {
    const px = PX_PER_DAY[zoom];
    return makeScale(fillRange(fitRange(items, today, zoom, weekStartsOn), px, width), zoom);
  }
  const range = planRange(items, today);
  const room = width || 900;
  const px = Math.min(PX_PER_DAY.days, room / spanDays(range.start, range.end));
  // A hair of slack: rounding must never make a chart that fits scroll.
  const filled = px === PX_PER_DAY.days ? fillRange(range, px, room - px) : range;
  return makeScale(filled, detailFor(px), px);
}

/** The next zoom level finer (`dir` 1) or coarser (-1); from "fit" it depends on how wide a day is now. */
export function stepZoom(zoom: Zoom, dir: 1 | -1, pxPerDay: number): Zoom {
  const current = zoom === "fit" ? pxPerDay : PX_PER_DAY[zoom];
  if (dir === 1) return [...DETAILS].reverse().find((d) => PX_PER_DAY[d] > current * 1.05) ?? zoom;
  return DETAILS.find((d) => PX_PER_DAY[d] < current / 1.05) ?? zoom;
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

/** First and last day of everything on the plan, or null without any. */
export function extentOf(items: readonly DayRange[]): { start: ISODate; end: ISODate } | null {
  if (items.length === 0) return null;
  return {
    start: items.reduce((m, i) => (i.startDate < m ? i.startDate : m), items[0]!.startDate),
    end: items.reduce((m, i) => (i.endDate > m ? i.endDate : m), items[0]!.endDate),
  };
}

/** The whole plan with a little air around it (for "fit" and exports); at least two weeks. */
export function planRange(items: readonly DayRange[], today: ISODate): { start: ISODate; end: ISODate } {
  const extent = extentOf(items) ?? { start: today, end: addDays(today, 56) };
  const air = Math.max(2, Math.round(spanDays(extent.start, extent.end) * 0.03));
  const start = clampDay(addDays(extent.start, -air));
  const end = clampDay(addDays(extent.end, air));
  return spanDays(start, end) < 14 ? { start, end: addDays(start, 13) } : { start, end };
}

/** Per level: padding around the plan, how close today must be to be included, the minimum length. */
const FIT: Record<Detail, { before: number; after: number; near: number; min: number }> = {
  days: { before: 3, after: 10, near: 30, min: 28 },
  weeks: { before: 7, after: 14, near: 60, min: 42 },
  months: { before: 14, after: 30, near: 180, min: 180 },
  quarters: { before: 30, after: 90, near: 365, min: 365 },
  years: { before: 60, after: 180, near: 730, min: 1095 },
};

/**
 * The visible range: everything on the plan (and today when it is near) with some padding, snapped
 * to whole weeks, months, quarters or years and never narrower than a sensible minimum.
 */
export function fitRange(
  items: readonly DayRange[],
  today: ISODate,
  zoom: Detail,
  weekStartsOn: number,
): { start: ISODate; end: ISODate } {
  const { before, after, near, min } = FIT[zoom];
  const extent = extentOf(items);
  let lo = extent?.start ?? addDays(today, -7);
  let hi = extent?.end ?? addDays(today, 56);
  // Today is part of the picture unless the plan is far away from it.
  if (extent && today >= addDays(lo, -near) && today <= addDays(hi, near)) {
    if (today < lo) lo = today;
    if (today > hi) hi = today;
  }
  lo = clampDay(addDays(lo, -before));
  hi = clampDay(addDays(hi, after));
  if (spanDays(lo, hi) < min) hi = addDays(lo, min - 1);
  if (zoom === "days" || zoom === "weeks") return { start: weekStart(lo, weekStartsOn), end: addDays(weekStart(hi, weekStartsOn), 6) };
  if (zoom === "months") return { start: monthStart(lo), end: monthEnd(hi) };
  if (zoom === "quarters") return { start: quarterStart(lo), end: addDays(nextQuarter(hi), -1) };
  return { start: `${lo.slice(0, 4)}-01-01`, end: `${hi.slice(0, 4)}-12-31` };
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

/**
 * The two header rows: months over days or weeks, years over months, quarters over months, years
 * over quarters. Cells at the edges are clipped to the range.
 */
export function headerCells(
  range: { start: ISODate; end: ISODate },
  zoom: Detail,
  weekStartsOn: number,
): { top: HeaderCell[]; bottom: HeaderCell[] } {
  const months = () => cells(range, (d) => addDays(monthEnd(d), 1), monthStart);
  const quarters = () => cells(range, nextQuarter, quarterStart);
  const years = () => cells(range, (d) => `${Number(d.slice(0, 4)) + 1}-01-01`, (d) => `${d.slice(0, 4)}-01-01`);
  switch (zoom) {
    case "days":
      return { top: months(), bottom: cells(range, (d) => addDays(d, 1)) };
    case "weeks":
      return { top: months(), bottom: cells(range, (d) => addDays(d, 7), (d) => weekStart(d, weekStartsOn)) };
    case "months":
      return { top: years(), bottom: months() };
    case "quarters":
      return { top: quarters(), bottom: months() };
    case "years":
      return { top: years(), bottom: quarters() };
  }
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

export type PhaseOrder = { id: string; position: number };

/** `ids` with `id` taken out and put back at `index` (clamped). */
export function moveTo(ids: readonly string[], id: string, index: number): string[] {
  const rest = ids.filter((x) => x !== id);
  rest.splice(Math.max(0, Math.min(rest.length, index)), 0, id);
  return rest;
}

/**
 * Moves a phase to row `index` and renumbers every row 0…n-1, so equal or gappy positions can't make
 * the order ambiguous. Returns null when nothing changes (or for an unknown id).
 */
export function movePhaseTo(
  phases: readonly Pick<TimelinePhase, "position" | "startDate" | "id">[],
  id: string,
  index: number,
): PhaseOrder[] | null {
  const ids = sortPhases(phases).map((p) => p.id);
  const from = ids.indexOf(id);
  if (from === -1) return null;
  const next = moveTo(ids, id, index);
  if (next.indexOf(id) === from) return null;
  return next.map((phaseId, position) => ({ id: phaseId, position }));
}

/** Moves a phase one row up or down (`dir` -1 / 1); null at the ends. */
export function movePhaseRow(
  phases: readonly Pick<TimelinePhase, "position" | "startDate" | "id">[],
  id: string,
  dir: -1 | 1,
): PhaseOrder[] | null {
  const from = sortPhases(phases).findIndex((p) => p.id === id);
  return from === -1 ? null : movePhaseTo(phases, id, from + dir);
}

/**
 * Where a dragged row lands: `heights` are the other rows (phases with whatever is expanded under
 * them) in order, `y` is the top of the dragged row. It passes a neighbour at that neighbour's
 * middle, in both directions, whatever the heights are.
 */
export function dropIndex(heights: readonly number[], y: number): number {
  let top = 0;
  let index = 0;
  for (const h of heights) {
    if (top + h / 2 >= y) break;
    top += h;
    index += 1;
  }
  return index;
}

/** The item `step` places after `id` in a list, stopping at the ends (arrow / J / K selection). */
export function stepId(ids: readonly string[], current: string | null, step: 1 | -1): string | null {
  if (ids.length === 0) return null;
  const at = current ? ids.indexOf(current) : -1;
  if (at === -1) return step === 1 ? ids[0]! : ids[ids.length - 1]!;
  return ids[Math.max(0, Math.min(ids.length - 1, at + step))]!;
}
