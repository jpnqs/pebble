/**
 * Pure helpers for the "Last week" card on This Week: which projects moved, and how to undo
 * carrying last week's leftovers into this week's tray. No React: unit-tested in last-week.test.ts.
 */
import type { ISODate } from "@/lib/dates";
import type { Placement } from "@/lib/tasks/placement";

/** Projects with the most finished tasks (most first, then by name), at most `limit`. */
export function movedProjects(finished: { project: { id: string; name: string } | null }[], limit = 3) {
  const counts = new Map<string, { name: string; count: number }>();
  for (const t of finished) {
    if (!t.project) continue;
    const entry = counts.get(t.project.id) ?? { name: t.project.name, count: 0 };
    entry.count += 1;
    counts.set(t.project.id, entry);
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((p) => p.name);
}

type Placed = { id: string; scheduledDate: ISODate | null; scheduledWeek: ISODate | null; scheduledTime: string | null };

/**
 * How to put carried tasks back where they were: one move per original place (a day or a week)
 * plus the start times a move drops.
 */
export function restorePlan(tasks: Placed[]) {
  const moves = new Map<string, { placement: Placement; ids: string[] }>();
  const times: { id: string; time: string }[] = [];
  for (const t of tasks) {
    const placement: Placement | null = t.scheduledDate
      ? { kind: "date", date: t.scheduledDate }
      : t.scheduledWeek
        ? { kind: "week", weekStart: t.scheduledWeek }
        : null;
    if (!placement) continue;
    const key = JSON.stringify(placement);
    const move = moves.get(key) ?? { placement, ids: [] };
    move.ids.push(t.id);
    moves.set(key, move);
    if (t.scheduledDate && t.scheduledTime) times.push({ id: t.id, time: t.scheduledTime });
  }
  return { moves: [...moves.values()], times };
}
