/**
 * Capacity check for the morning plan. Pure: unit-tested in capacity.test.ts.
 */

export type CapacityTask = { id: string; priority: number; estimateMin: number | null; focusDate: string | null };

export type CapacityResult = {
  planned: number;
  capacity: number;
  over: boolean;
  /** Tasks to suggest moving (lowest priority first), enough to fit again when possible. */
  suggestions: string[];
  /** Planned minutes once the suggestions move. */
  plannedAfter: number;
  /** Tasks without an estimate (they count as 0). */
  unestimated: number;
};

export function capacityCheck(tasks: CapacityTask[], capacity: number, today: string): CapacityResult {
  const planned = tasks.reduce((sum, t) => sum + (t.estimateMin ?? 0), 0);
  const unestimated = tasks.filter((t) => !t.estimateMin).length;
  const base = { planned, capacity, unestimated };
  if (planned <= capacity) return { ...base, over: false, suggestions: [], plannedAfter: planned };

  // Never suggest moving a focus task; among the rest, lowest priority first, then the bigger ones
  // (fewer moves to fit), then keep the original order.
  const candidates = tasks
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.focusDate !== today && (t.estimateMin ?? 0) > 0)
    .sort((a, b) => a.t.priority - b.t.priority || (b.t.estimateMin ?? 0) - (a.t.estimateMin ?? 0) || a.i - b.i);

  const suggestions: string[] = [];
  let remaining = planned;
  for (const { t } of candidates) {
    if (remaining <= capacity) break;
    suggestions.push(t.id);
    remaining -= t.estimateMin ?? 0;
  }
  return { ...base, over: true, suggestions, plannedAfter: remaining };
}
