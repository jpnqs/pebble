/**
 * Pure helpers for the hint shown while dragging a task over This Week: how full a day becomes
 * with the task, and which day ahead is the lightest. No React: unit-tested in drag-hint.test.ts.
 */
import type { ISODate } from "@/lib/dates";
import type { WeekDayInfo } from "./week";

type Dragged = { id: string; estimateMin: number | null; scheduledDate: string | null };
type Planned = { id: string; estimateMin: number | null; scheduledDate: string | null };

/** Minutes planned per day of the week, leaving out the dragged task (it's in the air). */
export function loadsWithout(tasks: Planned[], dragged: Pick<Dragged, "id"> | null) {
  const out = new Map<ISODate, number>();
  for (const t of tasks) {
    if (!t.scheduledDate || t.id === dragged?.id) continue;
    out.set(t.scheduledDate, (out.get(t.scheduledDate) ?? 0) + (t.estimateMin ?? 0));
  }
  return out;
}

/** Minutes a day would hold with the dragged task dropped on it. */
export function loadAfterDrop(loads: Map<ISODate, number>, date: ISODate, dragged: Dragged) {
  return (loads.get(date) ?? 0) + (dragged.estimateMin ?? 0);
}

/**
 * The lightest day from today on (earliest wins a tie), or null when there's nothing to point at:
 * no day ahead, or every day ahead is equally full (all empty, say).
 */
export function lightestDayAhead(days: WeekDayInfo[], loads: Map<ISODate, number>): ISODate | null {
  const ahead = days.filter((d) => !d.isPast);
  if (ahead.length < 2) return null;
  const load = (d: WeekDayInfo) => loads.get(d.date) ?? 0;
  let best = ahead[0]!;
  for (const d of ahead) if (load(d) < load(best)) best = d;
  return ahead.every((d) => load(d) === load(best)) ? null : best.date;
}
