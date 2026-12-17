"use server";

/**
 * Kanban board column mutations of a project. Always scoped to the signed-in user via `getUserContext()`.
 * Moving tasks between columns is `setBoardColumn` in `server/tasks/actions.ts` (the only writer of tasks);
 * deleting a column moves its tasks to another one here, the one exception, and only touches `boardColumnId`.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { db } from "@/db";
import { projectColumns, projects, tasks } from "@/db/schema";
import { taskErrorCode, TaskActionError, type TaskErrorCode } from "@/lib/tasks/errors";
import { getUserContext } from "@/server/context";
import {
  cleanColumnName,
  defaultColumns,
  deleteVerdict,
  isValidBoard,
  MAX_COLUMNS,
  renumber,
  sortColumns,
  type BoardColumn,
} from "./lib/board";

export type BoardResult<T = undefined> = { ok: true; data: T } | { ok: false; error: TaskErrorCode | "last_column" | "done_column" | "too_many" };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const uuid = z.uuid();
const columnName = z.string().transform((v, ctx) => {
  const clean = cleanColumnName(v);
  if (!clean) ctx.addIssue({ code: "custom", message: "empty" });
  return clean ?? "";
});

function ok<T>(data: T): BoardResult<T> {
  revalidatePath("/", "layout");
  return { ok: true, data };
}

function fail(error: unknown): BoardResult<never> {
  const code = taskErrorCode(error);
  if (code === "unknown" || code === "conflict") console.error(error);
  return { ok: false, error: code };
}

const toColumn = (c: typeof projectColumns.$inferSelect): BoardColumn => ({
  id: c.id,
  name: c.name,
  position: c.position,
  isDone: c.isDone,
});

async function ownedProject(userId: string, projectId: string) {
  const project = await db.query.projects.findFirst({
    where: and(eq(projects.id, uuid.parse(projectId)), eq(projects.userId, userId)),
    columns: { id: true },
  });
  if (!project) throw new TaskActionError("not_found", "Project not found");
  return project;
}

async function ownedColumn(userId: string, id: string) {
  const column = await db.query.projectColumns.findFirst({
    where: and(eq(projectColumns.id, uuid.parse(id)), eq(projectColumns.userId, userId)),
  });
  if (!column) throw new TaskActionError("not_found", "Column not found");
  return column;
}

/** Serialises changes to one project's columns (lazy creation, add, delete) across requests. */
async function lockProject(tx: Tx, projectId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`board:${projectId}`}))`);
}

async function columnsOf(tx: Tx, userId: string, projectId: string) {
  const rows = await tx
    .select()
    .from(projectColumns)
    .where(and(eq(projectColumns.userId, userId), eq(projectColumns.projectId, projectId)))
    .orderBy(asc(projectColumns.position));
  return rows.map(toColumn);
}

/**
 * The project's columns; a project without any gets "To do", "Doing" and "Done" the first time
 * its board is opened.
 */
export async function ensureBoardColumns(projectId: string): Promise<BoardResult<BoardColumn[]>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, projectId);
    const t = await getTranslations("projects.board.defaults");
    const columns = await db.transaction(async (tx) => {
      await lockProject(tx, project.id);
      const existing = await columnsOf(tx, ctx.userId, project.id);
      if (existing.length > 0) return existing;
      const created = await tx
        .insert(projectColumns)
        .values(
          defaultColumns({ todo: t("todo"), doing: t("doing"), done: t("done") }).map((c) => ({
            ...c,
            userId: ctx.userId,
            projectId: project.id,
          })),
        )
        .returning();
      return sortColumns(created.map(toColumn));
    });
    return ok(columns);
  } catch (e) {
    return fail(e);
  }
}

/** Adds a column before the done column (so "Done" stays last until the user moves it). */
export async function addBoardColumn(projectId: string, name: string): Promise<BoardResult<BoardColumn[]>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, projectId);
    const clean = columnName.parse(name);
    const columns = await db.transaction(async (tx) => {
      await lockProject(tx, project.id);
      const existing = await columnsOf(tx, ctx.userId, project.id);
      if (existing.length >= MAX_COLUMNS) return null;
      const doneIndex = existing.findIndex((c) => c.isDone);
      const at = doneIndex === -1 ? existing.length : doneIndex;
      const [created] = await tx
        .insert(projectColumns)
        .values({ userId: ctx.userId, projectId: project.id, name: clean, position: at, isDone: false })
        .returning();
      const next = renumber([...existing.slice(0, at), toColumn(created!), ...existing.slice(at)]);
      await writePositions(tx, ctx.userId, next);
      return next;
    });
    return columns ? ok(columns) : { ok: false, error: "too_many" };
  } catch (e) {
    return fail(e);
  }
}

async function writePositions(tx: Tx, userId: string, columns: BoardColumn[]) {
  for (const c of columns) {
    await tx
      .update(projectColumns)
      .set({ position: c.position })
      .where(and(eq(projectColumns.id, c.id), eq(projectColumns.userId, userId)));
  }
}

export async function renameBoardColumn(id: string, name: string): Promise<BoardResult<BoardColumn>> {
  try {
    const ctx = await getUserContext();
    const column = await ownedColumn(ctx.userId, id);
    const [updated] = await db
      .update(projectColumns)
      .set({ name: columnName.parse(name) })
      .where(and(eq(projectColumns.id, column.id), eq(projectColumns.userId, ctx.userId)))
      .returning();
    return ok(toColumn(updated!));
  } catch (e) {
    return fail(e);
  }
}

/** Saves a new column order (`orderedIds` must be exactly the project's columns). */
export async function reorderBoardColumns(projectId: string, orderedIds: string[]): Promise<BoardResult<BoardColumn[]>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, projectId);
    const ids = z.array(uuid).max(MAX_COLUMNS).parse(orderedIds);
    const columns = await db.transaction(async (tx) => {
      await lockProject(tx, project.id);
      const existing = await columnsOf(tx, ctx.userId, project.id);
      const byId = new Map(existing.map((c) => [c.id, c]));
      if (ids.length !== existing.length || new Set(ids).size !== ids.length || ids.some((x) => !byId.has(x))) {
        throw new TaskActionError("invalid", "columns changed");
      }
      const next = renumber(ids.map((x) => byId.get(x)!));
      await writePositions(tx, ctx.userId, next);
      return next;
    });
    return ok(columns);
  } catch (e) {
    return fail(e);
  }
}

/** Makes a column the done column (the previous one becomes a normal column). */
export async function setDoneBoardColumn(id: string): Promise<BoardResult<BoardColumn[]>> {
  try {
    const ctx = await getUserContext();
    const column = await ownedColumn(ctx.userId, id);
    const columns = await db.transaction(async (tx) => {
      await lockProject(tx, column.projectId);
      await tx
        .update(projectColumns)
        .set({ isDone: false })
        .where(and(eq(projectColumns.userId, ctx.userId), eq(projectColumns.projectId, column.projectId)));
      await tx.update(projectColumns).set({ isDone: true }).where(eq(projectColumns.id, column.id));
      const next = await columnsOf(tx, ctx.userId, column.projectId);
      if (!isValidBoard(next)) throw new TaskActionError("invalid", "board");
      return next;
    });
    return ok(columns);
  } catch (e) {
    return fail(e);
  }
}

export type DeletedColumn = { column: BoardColumn; fallbackId: string; movedTaskIds: string[] };

/**
 * Deletes a column; its tasks move to the first remaining open column. The done column and the last
 * open column can't be deleted. Undo with `restoreBoardColumn`.
 */
export async function deleteBoardColumn(id: string): Promise<BoardResult<DeletedColumn & { columns: BoardColumn[] }>> {
  try {
    const ctx = await getUserContext();
    const column = await ownedColumn(ctx.userId, id);
    const result = await db.transaction(async (tx) => {
      await lockProject(tx, column.projectId);
      const existing = await columnsOf(tx, ctx.userId, column.projectId);
      const verdict = deleteVerdict(existing, column.id);
      if (!verdict.ok) return verdict;
      const moved = await tx
        .update(tasks)
        .set({ boardColumnId: verdict.fallbackId })
        .where(and(eq(tasks.userId, ctx.userId), eq(tasks.boardColumnId, column.id)))
        .returning({ id: tasks.id });
      await tx.delete(projectColumns).where(and(eq(projectColumns.id, column.id), eq(projectColumns.userId, ctx.userId)));
      const next = renumber(existing.filter((c) => c.id !== column.id));
      await writePositions(tx, ctx.userId, next);
      return {
        ok: true as const,
        column: toColumn(column),
        fallbackId: verdict.fallbackId,
        movedTaskIds: moved.map((m) => m.id),
        columns: next,
      };
    });
    if (!result.ok) return { ok: false, error: result.reason === "done" ? "done_column" : result.reason === "last" ? "last_column" : "not_found" };
    const { ok: _ok, ...data } = result;
    return ok(data);
  } catch (e) {
    return fail(e);
  }
}

/** Undo of `deleteBoardColumn`: brings the column back (same id and place) and its tasks with it. */
export async function restoreBoardColumn(
  column: BoardColumn,
  projectId: string,
  taskIds: string[],
): Promise<BoardResult<BoardColumn[]>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, projectId);
    const input = z
      .object({ id: uuid, name: columnName, position: z.number().int().min(0).max(MAX_COLUMNS), isDone: z.boolean() })
      .parse(column);
    const ids = z.array(uuid).max(5000).parse(taskIds);
    const columns = await db.transaction(async (tx) => {
      await lockProject(tx, project.id);
      const existing = await columnsOf(tx, ctx.userId, project.id);
      if (existing.some((c) => c.id === input.id)) return existing;
      await tx.insert(projectColumns).values({ ...input, userId: ctx.userId, projectId: project.id });
      const at = Math.min(input.position, existing.length);
      const next = renumber([...existing.slice(0, at), input, ...existing.slice(at)]);
      await writePositions(tx, ctx.userId, next);
      for (const taskId of ids) {
        await tx
          .update(tasks)
          .set({ boardColumnId: input.id })
          .where(and(eq(tasks.id, taskId), eq(tasks.userId, ctx.userId), eq(tasks.projectId, project.id)));
      }
      return next;
    });
    return ok(columns);
  } catch (e) {
    return fail(e);
  }
}
