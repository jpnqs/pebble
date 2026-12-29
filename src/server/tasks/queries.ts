import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, lte, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { people, projects, taskPeople, tasks, type Task } from "@/db/schema";
import { dayBoundsIn, type ISODate } from "@/lib/dates";
import type { UserContext } from "@/server/context";

/** A task plus the light-weight relations every list row shows. */
export type TaskView = Task & {
  project: { id: string; name: string; color: string } | null;
  people: {
    id: string;
    name: string;
    role: "related" | "waiting_on";
    followUpDate: string | null;
    /** When the link started (ISO timestamp, "waiting since"); missing on links made optimistically. */
    linkedAt?: string;
  }[];
  subtaskCount: number;
  subtaskDoneCount: number;
};

/**
 * Loads open (or matching) top-level tasks for the current user with project + people attached.
 * All views should go through this so rows look the same everywhere.
 */
export async function listTasks(
  ctx: Pick<UserContext, "userId">,
  where: SQL | undefined,
  opts: { includeDone?: boolean; includeSubtasks?: boolean; orderBy?: "rank" | "completedAt" } = {},
): Promise<TaskView[]> {
  const conditions = [eq(tasks.userId, ctx.userId), where];
  if (!opts.includeDone) conditions.push(eq(tasks.status, "open"));
  if (!opts.includeSubtasks) conditions.push(isNull(tasks.parentId));

  const rows = await db
    .select({ task: tasks, project: { id: projects.id, name: projects.name, color: projects.color } })
    .from(tasks)
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(...conditions))
    .orderBy(opts.orderBy === "completedAt" ? desc(tasks.completedAt) : asc(tasks.rank));

  return attachRelations(rows.map((r) => ({ ...r.task, project: r.project?.id ? r.project : null })));
}

/** Adds people and subtask counts to plain task rows (shared with `browse.ts`). */
export async function attachRelations(list: (Task & { project: TaskView["project"] })[]): Promise<TaskView[]> {
  if (list.length === 0) return [];
  const ids = list.map((t) => t.id);
  const [links, subs] = await Promise.all([
    db
      .select({
        taskId: taskPeople.taskId,
        id: people.id,
        name: people.name,
        role: taskPeople.role,
        followUpDate: taskPeople.followUpDate,
        linkedAt: taskPeople.createdAt,
      })
      .from(taskPeople)
      .innerJoin(people, eq(people.id, taskPeople.personId))
      .where(inArray(taskPeople.taskId, ids)),
    db
      .select({ parentId: tasks.parentId, status: tasks.status })
      .from(tasks)
      .where(inArray(tasks.parentId, ids)),
  ]);
  return list.map((t) => {
    const mine = subs.filter((s) => s.parentId === t.id && s.status !== "cancelled");
    return {
      ...t,
      people: links
        .filter((l) => l.taskId === t.id)
        .map((l) => ({
          id: l.id,
          name: l.name,
          role: l.role,
          followUpDate: l.followUpDate,
          linkedAt: l.linkedAt.toISOString(),
        })),
      subtaskCount: mine.length,
      subtaskDoneCount: mine.filter((s) => s.status === "done").length,
    };
  });
}

// ── Core views ───────────────────────────────────────────────────────────────

export function getInboxTasks(ctx: UserContext) {
  return listTasks(ctx, eq(tasks.list, "inbox"));
}

/** How many things wait in the Inbox: open top-level tasks (the nav badge adds requests from connections). */
export async function countInboxTasks(userId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.list, "inbox"), eq(tasks.status, "open"), isNull(tasks.parentId)));
  return row?.n ?? 0;
}

export function getSomedayTasks(ctx: UserContext) {
  return listTasks(ctx, eq(tasks.list, "someday"));
}

/** Today's open tasks (focus first is up to the UI) plus leftovers from earlier days. */
export async function getTodayTasks(ctx: UserContext) {
  const [today, leftovers] = await Promise.all([
    listTasks(ctx, and(eq(tasks.list, "active"), eq(tasks.scheduledDate, ctx.today))),
    listTasks(ctx, and(eq(tasks.list, "active"), lt(tasks.scheduledDate, ctx.today))),
  ]);
  return { today, leftovers };
}

/** Tasks finished on a given day (for "done today" sections and the evening routine). */
export function getCompletedOn(ctx: UserContext, day: ISODate = ctx.today) {
  const [start, end] = dayBoundsIn(day, ctx.settings.timezone);
  return listTasks(
    ctx,
    and(eq(tasks.status, "done"), gte(tasks.completedAt, start), lt(tasks.completedAt, end)),
    { includeDone: true, orderBy: "completedAt" },
  );
}

/** Open tasks scheduled within [from, to] or planned for the week starting `from`. */
export function getTasksBetween(ctx: UserContext, from: ISODate, to: ISODate) {
  return listTasks(
    ctx,
    and(
      eq(tasks.list, "active"),
      or(and(gte(tasks.scheduledDate, from), lte(tasks.scheduledDate, to)), eq(tasks.scheduledWeek, from)),
    ),
  );
}

export async function getTask(ctx: Pick<UserContext, "userId">, id: string) {
  const [task] = await listTasks(ctx, eq(tasks.id, id), { includeDone: true, includeSubtasks: true });
  if (!task) return null;
  const subtasks = await listTasks(ctx, eq(tasks.parentId, id), { includeDone: true, includeSubtasks: true });
  return { ...task, subtasks };
}
