/**
 * Recurring tasks: pure rules for creating (and undoing) the next occurrence when a recurring
 * task is completed. Used by `setTaskStatus` on the server and by the detail panel's hint.
 * No React, no database: unit-tested in occurrence.test.ts.
 */
import type { ISODate } from "@/lib/dates";
import { describeRule, nextOccurrence, RECURRENCE_PRESETS } from "@/lib/tasks/recurrence";

type RecurringFields = {
  id: string;
  recurrence: string | null;
  recurrenceSourceId: string | null;
  scheduledDate: ISODate | null;
};

export type OccurrencePlan = {
  /** Day the next occurrence is scheduled for. */
  date: ISODate;
  /** Id of the first task in the series (shared by every occurrence). */
  sourceId: string;
};

/**
 * Where the next occurrence of `task` goes when it is completed on `today`: anchored at its
 * scheduled day (or today), strictly after the later of today and that day. Null when the task
 * doesn't repeat or the rule is invalid/finished.
 */
export function planNextOccurrence(task: RecurringFields, today: ISODate): OccurrencePlan | null {
  if (!task.recurrence?.trim()) return null;
  const anchor = task.scheduledDate ?? today;
  const after = anchor > today ? anchor : today;
  const date = nextOccurrence(task.recurrence, anchor, after);
  if (!date) return null;
  return { date, sourceId: task.recurrenceSourceId ?? task.id };
}

type OccurrenceCandidate = {
  id: string;
  title: string;
  status: "open" | "done" | "cancelled";
  scheduledDate: ISODate | null;
  recurrenceSourceId: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

/** An occurrence of the series on the planned day already exists (so don't create another). */
export function findExistingOccurrence<T extends OccurrenceCandidate>(
  candidates: T[],
  plan: OccurrencePlan,
  excludeId?: string,
): T | undefined {
  return candidates.find(
    (c) => c.id !== excludeId && c.recurrenceSourceId === plan.sourceId && c.scheduledDate === plan.date,
  );
}

/** Edits within this window of creation count as "untouched" (same insert statement / clock skew). */
const UNTOUCHED_MS = 1000;

/**
 * Whether a generated occurrence is still exactly as it was created (open, same title, same day,
 * never updated), so undoing the completion may delete it without losing anything.
 */
export function isUntouchedOccurrence(
  candidate: OccurrenceCandidate,
  original: { title: string },
  plan: OccurrencePlan,
): boolean {
  const created = new Date(candidate.createdAt).getTime();
  const updated = new Date(candidate.updatedAt).getTime();
  return (
    candidate.status === "open" &&
    candidate.title === original.title &&
    candidate.recurrenceSourceId === plan.sourceId &&
    candidate.scheduledDate === plan.date &&
    Math.abs(updated - created) <= UNTOUCHED_MS
  );
}

/** Fields copied from a completed recurring task to its next occurrence (placement and rank come separately). */
export function occurrenceCopy<
  T extends {
    title: string;
    notes: string;
    projectId: string | null;
    priority: number;
    estimateMin: number | null;
    recurrence: string | null;
    scheduledTime: string | null;
  },
>(task: T) {
  return {
    title: task.title,
    notes: task.notes,
    projectId: task.projectId,
    priority: task.priority,
    estimateMin: task.estimateMin,
    recurrence: task.recurrence,
    scheduledTime: task.scheduledTime,
  };
}

// ── Presets (detail panel) ───────────────────────────────────────────────────

export type RecurrencePresetKey = keyof typeof RECURRENCE_PRESETS;

export const RECURRENCE_PRESET_KEYS = Object.keys(RECURRENCE_PRESETS) as RecurrencePresetKey[];

const normalizeRule = (rule: string) =>
  rule
    .trim()
    .replace(/^RRULE:/i, "")
    .toUpperCase()
    .split(";")
    .filter(Boolean)
    .sort()
    .join(";");

/** Which preset a stored rule is ("none" when empty, "custom" for anything else). */
export function recurrencePresetOf(rule: string | null | undefined): RecurrencePresetKey | "none" | "custom" {
  if (!rule?.trim()) return "none";
  const normalized = normalizeRule(rule);
  return RECURRENCE_PRESET_KEYS.find((key) => normalizeRule(RECURRENCE_PRESETS[key]) === normalized) ?? "custom";
}

/** English summary of a custom rule ("every Monday"), or the raw rule when it can't be described. */
export function describeRecurrence(rule: string): string {
  return describeRule(rule) ?? rule;
}
