/**
 * Pure task-list logic used by the client building blocks (optimistic merging, ordering,
 * selection, estimates). No React, no server imports: unit-tested in model.test.ts.
 */
import { generateKeyBetween } from "fractional-indexing";
import type { ISODate } from "@/lib/dates";
import type { Placement, PlacementContext } from "@/lib/tasks/placement";
import type { TaskView } from "@/server/tasks/queries";

export type { TaskView };

/** What every list needs to know about "when": today's ISO day and the user's week start. */
export type TaskListCtx = PlacementContext;

/** A pending optimistic change to one task. */
export type TaskOverride = { patch: Partial<TaskView>; removed?: boolean };

/** A task created on the client that the server has not confirmed (or not re-rendered) yet. */
export type CreatedTask = { task: TaskView; listId: string; realId?: string };

export const TEMP_PREFIX = "temp-";
export const isTempId = (id: string) => id.startsWith(TEMP_PREFIX);
/** Longest task title the server accepts (`createTask` / `updateTask`). */
export const TITLE_MAX = 500;

/** The placement that puts a task back where it is now (used for undo). */
export function placementOf(task: Pick<TaskView, "list" | "scheduledDate" | "scheduledWeek">): Placement {
  if (task.list === "inbox") return { kind: "inbox" };
  if (task.list === "someday") return { kind: "someday" };
  if (task.scheduledDate) return { kind: "date", date: task.scheduledDate };
  if (task.scheduledWeek) return { kind: "week", weekStart: task.scheduledWeek };
  return { kind: "anytime" };
}

type PlaceFields = Pick<TaskView, "status" | "list" | "scheduledDate" | "scheduledWeek">;

/** Same status and planning place: the default rule for "does this task still belong in its list?". */
export function samePlace(a: PlaceFields, b: PlaceFields) {
  return (
    a.status === b.status && a.list === b.list && a.scheduledDate === b.scheduledDate && a.scheduledWeek === b.scheduledWeek
  );
}

export function applyOverride(task: TaskView, override: TaskOverride | undefined): TaskView | null {
  if (!override) return task;
  if (override.removed) return null;
  return { ...task, ...override.patch };
}

/** Compare fractional-index ranks (plain code-point order, as the database does with "C" collation keys). */
export function compareRank(a: { rank: string }, b: { rank: string }) {
  return a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0;
}

export type ResolveInput = {
  /** Tasks this list received from the server, in display order. */
  base: TaskView[];
  /** Every task known on the page (from all mounted lists); only used with `match`. */
  pool?: TaskView[];
  created?: CreatedTask[];
  overrides?: ReadonlyMap<string, TaskOverride>;
  /**
   * Membership rule. With `match`, any known task that matches shows up (so a task moved from
   * Leftovers appears in Today instantly). Without it, a base task stays while its status and
   * place are unchanged, and tasks created from this list are added.
   */
  match?: (task: TaskView) => boolean;
  listId?: string;
  sort?: "rank" | "none";
};

/** Merges server data with optimistic state into what a list should render right now. */
export function resolveTasks({
  base,
  pool = [],
  created = [],
  overrides = new Map(),
  match,
  listId,
  sort = "rank",
}: ResolveInput): TaskView[] {
  const seen = new Set<string>();
  const out: TaskView[] = [];
  const push = (task: TaskView, keep: (t: TaskView) => boolean) => {
    if (seen.has(task.id)) return;
    seen.add(task.id);
    const next = applyOverride(task, overrides.get(task.id));
    if (next && keep(next)) out.push(next);
  };

  const baseRule = (original: TaskView) => (t: TaskView) => (match ? match(t) : samePlace(original, t));
  for (const task of base) push(task, baseRule(task));
  if (match) for (const task of pool) push(task, match);

  const known = new Set([...base.map((t) => t.id), ...pool.map((t) => t.id)]);
  for (const entry of created) {
    if (entry.realId && known.has(entry.realId)) continue;
    if (!match && entry.listId !== listId) continue;
    push(entry.task, match ?? (() => true));
  }

  return sort === "rank" ? out.sort(compareRank) : out;
}

/**
 * Where a task lands when moved one step up/down: its new neighbours (for `reorderTask`)
 * and a rank for the optimistic update. Returns null at the edges.
 */
export function rankForStep(items: TaskView[], index: number, dir: -1 | 1) {
  return rankForIndex(items, index, index + dir);
}

/** Like `rankForStep`, for any new index in the list. Returns null when that is no move. */
export function rankForIndex(items: TaskView[], index: number, target: number) {
  if (index === target || index < 0 || index >= items.length || target < 0 || target >= items.length) return null;
  const rest = items.filter((_, i) => i !== index);
  // In `rest`, the moved task goes to position `target`.
  const before = rest[target - 1] ?? null;
  const after = rest[target] ?? null;
  let lo = before?.rank ?? null;
  let hi = after?.rank ?? null;
  if (lo && hi && lo >= hi) [lo, hi] = [hi, lo];
  const rank = generateKeyBetween(lo, hi === lo ? null : hi);
  return { beforeId: before?.id ?? null, afterId: after?.id ?? null, rank };
}

/** After the list changed, keep the selection on the same task, or on its old slot if it left. */
export function nextSelection(ids: string[], selectedId: string | null, lastIndex: number) {
  if (ids.length === 0) return null;
  if (selectedId && ids.includes(selectedId)) return selectedId;
  if (!selectedId) return null;
  return ids[Math.min(Math.max(lastIndex, 0), ids.length - 1)]!;
}

/**
 * Where the selection goes after the list changed from `prevIds` to `ids`. The selected task wins
 * while it is still there. When it left (completed, moved, deleted), the selection lands on the
 * row that took its place (the next surviving row from before), or on the previous surviving
 * one when it was at the end. Falls back to the old slot when nothing from before survived.
 */
export function selectionAfterChange(prevIds: string[], ids: string[], selectedId: string | null, lastIndex = 0) {
  if (!selectedId || ids.length === 0) return null;
  if (ids.includes(selectedId)) return selectedId;
  const position = prevIds.indexOf(selectedId);
  if (position === -1) return nextSelection(ids, selectedId, lastIndex);
  const present = new Set(ids);
  for (let i = position + 1; i < prevIds.length; i++) if (present.has(prevIds[i]!)) return prevIds[i]!;
  for (let i = position - 1; i >= 0; i--) if (present.has(prevIds[i]!)) return prevIds[i]!;
  return ids[Math.min(position, ids.length - 1)]!;
}

export function sumEstimates(tasks: Pick<TaskView, "estimateMin">[]) {
  return tasks.reduce((sum, t) => sum + (t.estimateMin ?? 0), 0);
}

/** Splits minutes into hours and minutes for display ("1h 30m"). */
export function splitMinutes(total: number) {
  return { h: Math.floor(total / 60), m: total % 60 };
}

/** "HH:MM:SS" or "HH:MM" from Postgres → "HH:MM". */
export function shortTime(time: string | null | undefined) {
  return time ? time.slice(0, 5) : null;
}

export function isFocusedOn(task: Pick<TaskView, "focusDate" | "status">, day: ISODate) {
  return task.focusDate === day && task.status === "open";
}

/** Today's open tasks split into focus (max 3 shown first) and the rest. */
export function splitFocus(tasks: TaskView[], today: ISODate) {
  const focus = tasks.filter((t) => isFocusedOn(t, today));
  const rest = tasks.filter((t) => !isFocusedOn(t, today));
  return { focus, rest };
}

/** Builds the optimistic row for a task that is being created. */
export function draftTask(
  fields: Partial<TaskView> & Pick<TaskView, "title" | "list" | "scheduledDate" | "scheduledWeek">,
  id: string,
  rank: string,
): TaskView {
  const now = new Date();
  return {
    id,
    userId: "",
    notes: "",
    carryCount: 0,
    status: "open",
    scheduledTime: null,
    dueDate: null,
    focusDate: null,
    priority: 0,
    estimateMin: null,
    projectId: null,
    boardColumnId: null,
    phaseId: null,
    parentId: null,
    meetingId: null,
    recurrence: null,
    recurrenceSourceId: null,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    project: null,
    people: [],
    subtaskCount: 0,
    subtaskDoneCount: 0,
    ...fields,
    rank,
  };
}
