/**
 * The quiet "rhythm" dot row: one dot per day, done / partly / none. No streaks.
 * Pure: unit-tested in rhythm.test.ts.
 */
import { addDaysISO, type ISODate } from "@/lib/dates";

export type RhythmState = "done" | "partly" | "none";
export type RhythmDay = { date: ISODate; state: RhythmState };

export type RunLike = {
  currentStep: number;
  completedAt: Date | string | null;
  data: Record<string, unknown>;
};

/** A run's state for the rhythm row. A "Not today" dismissal without any progress is no run at all. */
export function runState(run: RunLike): RhythmState {
  if (run.completedAt) return "done";
  if (run.data.dismissed && run.currentStep === 0 && !run.data.stepId) return "none";
  return "partly";
}

/** The last `days` days (oldest first) with the best state seen each day. */
export function rhythmDays(today: ISODate, marks: { date: ISODate; state: RhythmState }[], days = 14): RhythmDay[] {
  const rank: Record<RhythmState, number> = { none: 0, partly: 1, done: 2 };
  const best = new Map<ISODate, RhythmState>();
  for (const m of marks) {
    const prev = best.get(m.date) ?? "none";
    if (rank[m.state] > rank[prev]) best.set(m.date, m.state);
  }
  return Array.from({ length: days }, (_, i) => {
    const date = addDaysISO(today, i - days + 1);
    return { date, state: best.get(date) ?? "none" };
  });
}
