/**
 * Pure helper for "Turn into a routine": a custom checklist routine prefilled from task titles
 * (a meeting's action items, a project's open tasks), opened in the routine editor for review.
 * No React: unit-tested in routine-draft.test.ts.
 */

/** Limits of the routine editor / `createRoutine`. */
const MAX_STEPS = 50;
const MAX_STEP = 200;
const MAX_NAME = 120;

export type RoutineDraft = {
  name: string;
  steps: { id: string; title: string }[];
  weekdays: number[];
  time: string | null;
  active: boolean;
};

const randomId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2);

/** Steps in order, trimmed, without blanks or repeats (case-insensitive), within the editor's limits. */
export function routineDraft(name: string, titles: string[], makeId: () => string = randomId): RoutineDraft {
  const seen = new Set<string>();
  const steps: RoutineDraft["steps"] = [];
  for (const raw of titles) {
    const title = raw.replace(/\s+/g, " ").trim().slice(0, MAX_STEP);
    const key = title.toLowerCase();
    if (!title || seen.has(key)) continue;
    seen.add(key);
    steps.push({ id: makeId(), title });
    if (steps.length === MAX_STEPS) break;
  }
  return { name: name.trim().slice(0, MAX_NAME), steps, weekdays: [], time: null, active: true };
}
