/** Project color names, in swatch order. Rendered with `projectColor()` from the tasks feature. */
export const PROJECT_COLORS = [
  "sage",
  "moss",
  "teal",
  "sky",
  "slate",
  "lavender",
  "rose",
  "clay",
  "sand",
  "amber",
] as const;

export type ProjectColorName = (typeof PROJECT_COLORS)[number];

export const PROJECT_STATUSES = ["active", "paused", "done"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const DECISION_STATUSES = ["proposed", "accepted", "superseded"] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

/** A calm default for the next new project: the first color not used yet (cycles when all are taken). */
export function nextColor(used: readonly string[]): ProjectColorName {
  const free = PROJECT_COLORS.find((c) => !used.includes(c));
  return free ?? PROJECT_COLORS[used.length % PROJECT_COLORS.length]!;
}
