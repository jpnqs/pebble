/**
 * Pure kanban board rules (no React, no server imports): default columns, which column a task shows in,
 * reordering, the "one done column" invariant and what happens when a column is deleted. Tested in board.test.ts.
 */

export type BoardColumn = { id: string; name: string; position: number; isDone: boolean };

/** The bits of a task the board looks at. */
export type BoardTask = { status: "open" | "done" | "cancelled"; boardColumnId: string | null };

export const COLUMN_NAME_MAX = 40;
export const MAX_COLUMNS = 12;
/** How many finished tasks the done column shows before "Show more". */
export const DONE_VISIBLE = 10;

/** Default columns for a project that has none yet (names come from the caller's translations). */
export function defaultColumns(names: { todo: string; doing: string; done: string }) {
  return [
    { name: names.todo, position: 0, isDone: false },
    { name: names.doing, position: 1, isDone: false },
    { name: names.done, position: 2, isDone: true },
  ];
}

/** A column name as stored: trimmed, single spaces, capped. Null when nothing is left. */
export function cleanColumnName(name: string): string | null {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, COLUMN_NAME_MAX);
  return clean || null;
}

export function sortColumns<T extends { position: number }>(columns: readonly T[]): T[] {
  return [...columns].sort((a, b) => a.position - b.position);
}

/** The columns with positions renumbered 0…n-1 in the given order. */
export function renumber<T extends { position: number }>(columns: readonly T[]): T[] {
  return columns.map((c, position) => ({ ...c, position }));
}

export const doneColumn = (columns: readonly BoardColumn[]) => columns.find((c) => c.isDone) ?? null;
export const firstOpenColumn = (columns: readonly BoardColumn[]) => sortColumns(columns).find((c) => !c.isDone) ?? null;

/**
 * The column a task is shown in. Finished tasks live in the done column; an open task stays in its own
 * column when that is one of this project's open columns, otherwise (no column, a column of another
 * project, or the done column) in the first open column. Cancelled tasks aren't on the board.
 */
export function columnFor(task: BoardTask, columns: readonly BoardColumn[]): string | null {
  if (task.status === "cancelled") return null;
  if (task.status === "done") return doneColumn(columns)?.id ?? null;
  if (task.boardColumnId && columns.some((c) => c.id === task.boardColumnId && !c.isDone)) return task.boardColumnId;
  return firstOpenColumn(columns)?.id ?? null;
}

/**
 * The column to remember for undo: the task's own column when it is one of `columns`, otherwise null
 * (a column of another project or a deleted one can't be restored, "no column" shows in the first open one anyway).
 */
export function restorableColumn(task: Pick<BoardTask, "boardColumnId">, columns: readonly BoardColumn[]): string | null {
  return task.boardColumnId && columns.some((c) => c.id === task.boardColumnId) ? task.boardColumnId : null;
}

/** Groups tasks by column (keeping the input order); every column gets a (maybe empty) list. */
export function groupByColumn<T extends BoardTask>(tasks: readonly T[], columns: readonly BoardColumn[]) {
  const groups = new Map<string, T[]>(sortColumns(columns).map((c) => [c.id, []]));
  for (const task of tasks) {
    const id = columnFor(task, columns);
    if (id) groups.get(id)?.push(task);
  }
  return groups;
}

/** Moves a column to `toIndex` (clamped) and renumbers. Unknown ids leave the order unchanged. */
export function reorderColumns<T extends { id: string; position: number }>(columns: readonly T[], id: string, toIndex: number) {
  const sorted = sortColumns(columns);
  const from = sorted.findIndex((c) => c.id === id);
  if (from === -1) return renumber(sorted);
  const [moved] = sorted.splice(from, 1);
  sorted.splice(Math.min(Math.max(toIndex, 0), sorted.length), 0, moved!);
  return renumber(sorted);
}

/** One step left (-1) or right (+1). */
export function stepColumn<T extends { id: string; position: number }>(columns: readonly T[], id: string, dir: -1 | 1) {
  const index = sortColumns(columns).findIndex((c) => c.id === id);
  return index === -1 ? renumber(sortColumns(columns)) : reorderColumns(columns, id, index + dir);
}

/** The neighbouring column in `dir`, or null at the edge. */
export function neighbour(columns: readonly BoardColumn[], id: string, dir: -1 | 1) {
  const sorted = sortColumns(columns);
  const index = sorted.findIndex((c) => c.id === id);
  return index === -1 ? null : (sorted[index + dir] ?? null);
}

/** Makes `id` the done column (and only that one). Unknown id: unchanged. */
export function setDoneColumn<T extends { id: string; isDone: boolean }>(columns: readonly T[], id: string) {
  if (!columns.some((c) => c.id === id)) return [...columns];
  return columns.map((c) => ({ ...c, isDone: c.id === id }));
}

export type DeleteVerdict = { ok: true; fallbackId: string } | { ok: false; reason: "done" | "last" | "unknown" };

/**
 * Whether a column may be deleted, and where its tasks go. The done column stays (make another one
 * "done" first) and at least one open column must remain. Tasks move to the first remaining open column.
 */
export function deleteVerdict(columns: readonly BoardColumn[], id: string): DeleteVerdict {
  const column = columns.find((c) => c.id === id);
  if (!column) return { ok: false, reason: "unknown" };
  if (column.isDone) return { ok: false, reason: "done" };
  const rest = columns.filter((c) => c.id !== id);
  const fallback = firstOpenColumn(rest);
  if (!fallback) return { ok: false, reason: "last" };
  return { ok: true, fallbackId: fallback.id };
}

/** Whether a column set satisfies the invariants (exactly one done column, at least one open). */
export function isValidBoard(columns: readonly BoardColumn[]) {
  return columns.filter((c) => c.isDone).length === 1 && columns.some((c) => !c.isDone);
}

/**
 * What moving a task into `target` means for its status: the done column completes it, dragging a
 * finished task into an open column reopens it. `null` target (clearing the column) keeps the status.
 */
export function statusAfterMove(task: Pick<BoardTask, "status">, target: BoardColumn | null): "open" | "done" | null {
  if (!target) return null;
  if (target.isDone) return task.status === "done" ? null : "done";
  return task.status === "done" ? "open" : null;
}
