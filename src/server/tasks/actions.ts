"use server";

/**
 * Task mutations. The one place that writes to `tasks`; every feature calls these.
 * All actions are scoped to the signed-in user and revalidate the app layout,
 * so server components re-render with fresh data after the client's optimistic update.
 */
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { taskPeople, tasks, type Task } from "@/db/schema";
import { MAX_FOCUS, placementPatch, type Placement } from "@/lib/tasks/placement";
import { getUserContext } from "@/server/context";
import { resolvePersonId, resolveProjectId } from "./resolve";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hhmm = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/);

const personLink = z.object({
  /** Existing person id, or omit and give `name` to find-or-create by name. */
  personId: z.uuid().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  role: z.enum(["related", "waiting_on"]).default("related"),
  followUpDate: isoDate.nullish(),
});

const placementSchema: z.ZodType<Placement> = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("inbox") }),
  z.object({ kind: z.literal("today") }),
  z.object({ kind: z.literal("tomorrow") }),
  z.object({ kind: z.literal("date"), date: isoDate }),
  z.object({ kind: z.literal("thisWeek") }),
  z.object({ kind: z.literal("nextWeek") }),
  z.object({ kind: z.literal("week"), weekStart: isoDate }),
  z.object({ kind: z.literal("anytime") }),
  z.object({ kind: z.literal("someday") }),
]);

const createSchema = z.object({
  title: z.string().trim().min(1).max(500),
  notes: z.string().max(20_000).optional(),
  placement: placementSchema.optional(),
  scheduledTime: hhmm.nullish(),
  dueDate: isoDate.nullish(),
  priority: z.number().int().min(0).max(3).optional(),
  estimateMin: z.number().int().min(1).max(24 * 60).nullish(),
  projectId: z.uuid().nullish(),
  /** Find-or-create a project by name (quick add `#project`). Ignored when projectId is given. */
  projectName: z.string().trim().min(1).max(120).optional(),
  parentId: z.uuid().nullish(),
  meetingId: z.uuid().nullish(),
  recurrence: z.string().max(500).nullish(),
  people: z.array(personLink).max(20).optional(),
  /** Insert at the top of lists instead of the bottom. */
  prepend: z.boolean().optional(),
});
export type CreateTaskInput = z.input<typeof createSchema>;

const updateSchema = z
  .object({
    title: z.string().trim().min(1).max(500),
    notes: z.string().max(20_000),
    scheduledTime: hhmm.nullable(),
    dueDate: isoDate.nullable(),
    priority: z.number().int().min(0).max(3),
    estimateMin: z.number().int().min(1).max(24 * 60).nullable(),
    projectId: z.uuid().nullable(),
    parentId: z.uuid().nullable(),
    meetingId: z.uuid().nullable(),
    recurrence: z.string().max(500).nullable(),
  })
  .partial();
export type UpdateTaskInput = z.input<typeof updateSchema>;

function done<T>(data: T): ActionResult<T> {
  revalidatePath("/", "layout");
  return { ok: true, data };
}

function fail(error: unknown): ActionResult<never> {
  if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "Invalid input" };
  console.error(error);
  return { ok: false, error: error instanceof Error ? error.message : "Something went wrong" };
}

async function ownedTask(userId: string, id: string) {
  const task = await db.query.tasks.findFirst({ where: and(eq(tasks.id, id), eq(tasks.userId, userId)) });
  if (!task) throw new Error("Task not found");
  return task;
}

async function edgeRank(userId: string, edge: "first" | "last") {
  const [row] = await db
    .select({ rank: tasks.rank })
    .from(tasks)
    .where(eq(tasks.userId, userId))
    .orderBy(edge === "first" ? asc(tasks.rank) : desc(tasks.rank))
    .limit(1);
  return row?.rank ?? null;
}

async function linkPeople(userId: string, taskId: string, links: z.infer<typeof personLink>[]) {
  for (const link of links) {
    const personId = link.personId ?? (link.name ? await resolvePersonId(userId, link.name) : null);
    if (!personId) continue;
    await db
      .insert(taskPeople)
      .values({ taskId, personId, role: link.role, followUpDate: link.followUpDate ?? null })
      .onConflictDoUpdate({
        target: [taskPeople.taskId, taskPeople.personId],
        set: { role: link.role, followUpDate: link.followUpDate ?? null },
      });
  }
}

// ── Actions ──────────────────────────────────────────────────────────────────

export async function createTask(input: CreateTaskInput): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    const data = createSchema.parse(input);
    const placement = placementPatch(data.placement ?? { kind: "inbox" }, ctx);
    const projectId = data.projectId ?? (data.projectName ? await resolveProjectId(ctx.userId, data.projectName) : null);
    const rank = data.prepend
      ? generateKeyBetween(null, await edgeRank(ctx.userId, "first"))
      : generateKeyBetween(await edgeRank(ctx.userId, "last"), null);

    const [task] = await db
      .insert(tasks)
      .values({
        userId: ctx.userId,
        title: data.title,
        notes: data.notes ?? "",
        ...placement,
        scheduledTime: placement.scheduledDate ? (data.scheduledTime ?? null) : null,
        dueDate: data.dueDate ?? null,
        priority: data.priority ?? 0,
        estimateMin: data.estimateMin ?? null,
        projectId,
        parentId: data.parentId ?? null,
        meetingId: data.meetingId ?? null,
        recurrence: data.recurrence ?? null,
        rank,
      })
      .returning();
    if (data.people?.length) await linkPeople(ctx.userId, task!.id, data.people);
    return done(task!);
  } catch (e) {
    return fail(e);
  }
}

export async function updateTask(id: string, patch: UpdateTaskInput): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    await ownedTask(ctx.userId, id);
    const data = updateSchema.parse(patch);
    const [task] = await db.update(tasks).set(data).where(eq(tasks.id, id)).returning();
    return done(task!);
  } catch (e) {
    return fail(e);
  }
}

/** Move a task to a planning place (Today, a date, a week, Someday, …). */
export async function moveTask(id: string, placement: Placement): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    const current = await ownedTask(ctx.userId, id);
    const patch = placementPatch(placementSchema.parse(placement), ctx, current);
    const [task] = await db.update(tasks).set(patch).where(eq(tasks.id, id)).returning();
    return done(task!);
  } catch (e) {
    return fail(e);
  }
}

/** Move many tasks at once (routines: "move the rest to tomorrow"). */
export async function moveTasks(ids: string[], placement: Placement): Promise<ActionResult<number>> {
  try {
    const ctx = await getUserContext();
    const parsed = placementSchema.parse(placement);
    const owned = await db.query.tasks.findMany({ where: and(eq(tasks.userId, ctx.userId), inArray(tasks.id, ids)) });
    for (const current of owned) {
      await db.update(tasks).set(placementPatch(parsed, ctx, current)).where(eq(tasks.id, current.id));
    }
    return done(owned.length);
  } catch (e) {
    return fail(e);
  }
}

export async function setTaskStatus(id: string, status: "open" | "done" | "cancelled"): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    await ownedTask(ctx.userId, id);
    const [task] = await db
      .update(tasks)
      .set({ status, completedAt: status === "done" ? new Date() : null })
      .where(eq(tasks.id, id))
      .returning();
    // TODO(recurring): when a recurring task is done, create its next occurrence here.
    return done(task!);
  } catch (e) {
    return fail(e);
  }
}

export const completeTask = async (id: string) => setTaskStatus(id, "done");
export const reopenTask = async (id: string) => setTaskStatus(id, "open");

/** Mark/unmark as one of today's focus tasks (max 3 per day). */
export async function setFocus(id: string, focused: boolean): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    const current = await ownedTask(ctx.userId, id);
    if (focused) {
      const [{ count }] = (await db
        .select({ count: sql<number>`count(*)::int` })
        .from(tasks)
        .where(and(eq(tasks.userId, ctx.userId), eq(tasks.focusDate, ctx.today), eq(tasks.status, "open")))) as [
        { count: number },
      ];
      if (count >= MAX_FOCUS && current.focusDate !== ctx.today) return { ok: false, error: "focus_limit" };
    }
    const patch = focused
      ? { ...placementPatch({ kind: "today" }, ctx, current), focusDate: ctx.today }
      : { focusDate: null };
    const [task] = await db.update(tasks).set(patch).where(eq(tasks.id, id)).returning();
    return done(task!);
  } catch (e) {
    return fail(e);
  }
}

/** Reorder: place `id` between two neighbours (either may be null for start/end). */
export async function reorderTask(
  id: string,
  beforeId: string | null,
  afterId: string | null,
): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    await ownedTask(ctx.userId, id);
    const [before, after] = await Promise.all([
      beforeId ? ownedTask(ctx.userId, beforeId) : null,
      afterId ? ownedTask(ctx.userId, afterId) : null,
    ]);
    let lo = before?.rank ?? null;
    let hi = after?.rank ?? null;
    if (lo && hi && lo >= hi) [lo, hi] = [hi, lo];
    const rank = generateKeyBetween(lo, hi === lo ? null : hi);
    const [task] = await db.update(tasks).set({ rank }).where(eq(tasks.id, id)).returning();
    return done(task!);
  } catch (e) {
    return fail(e);
  }
}

/** Set (replace) the people linked to a task. */
export async function setTaskPeople(id: string, links: z.input<typeof personLink>[]): Promise<ActionResult<null>> {
  try {
    const ctx = await getUserContext();
    await ownedTask(ctx.userId, id);
    const parsed = z.array(personLink).parse(links);
    await db.delete(taskPeople).where(eq(taskPeople.taskId, id));
    await linkPeople(ctx.userId, id, parsed);
    return done(null);
  } catch (e) {
    return fail(e);
  }
}

/** Hard delete. Returns the deleted row so the client can offer undo via `restoreTask`. */
export async function deleteTask(id: string): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    const task = await ownedTask(ctx.userId, id);
    await db.delete(tasks).where(eq(tasks.id, id));
    return done(task);
  } catch (e) {
    return fail(e);
  }
}

/** Re-insert a task returned by `deleteTask` (undo). Subtasks and links are not restored. */
export async function restoreTask(task: Task): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    const [restored] = await db
      .insert(tasks)
      .values({ ...task, userId: ctx.userId, createdAt: new Date(task.createdAt), updatedAt: new Date() })
      .onConflictDoNothing()
      .returning();
    return done(restored ?? task);
  } catch (e) {
    return fail(e);
  }
}

/** Open subtasks of a parent, used by the detail panel after creating one. */
export async function listSubtasks(parentId: string) {
  const ctx = await getUserContext();
  return db.query.tasks.findMany({
    where: and(eq(tasks.userId, ctx.userId), eq(tasks.parentId, parentId)),
    orderBy: asc(tasks.rank),
  });
}

export async function countInbox() {
  const ctx = await getUserContext();
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(tasks)
    .where(and(eq(tasks.userId, ctx.userId), eq(tasks.list, "inbox"), eq(tasks.status, "open"), isNull(tasks.parentId)));
  return row?.count ?? 0;
}
