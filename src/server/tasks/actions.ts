"use server";

/**
 * Task mutations. The one place that writes to `tasks`; every feature calls these.
 * All actions are scoped to the signed-in user and revalidate the app layout,
 * so server components re-render with fresh data after the client's optimistic update.
 */
import { and, asc, desc, eq, gt, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { meetings, projectColumns, projectPhases, taskMeetings, taskPeople, tasks, type Task } from "@/db/schema";
import {
  findExistingOccurrence,
  isUntouchedOccurrence,
  occurrenceCopy,
  planNextOccurrence,
} from "@/features/tasks/lib/occurrence";
import { statusAfterMove } from "@/features/projects/lib/board";
import { carryAfterMove, carryAfterStatus, CARRY_MAX } from "@/lib/tasks/carry";
import { linkStartedAt } from "@/lib/tasks/links";
import { TaskActionError, taskErrorCode, type TaskErrorCode } from "@/lib/tasks/errors";
import { MAX_FOCUS, placementPatch, type Placement } from "@/lib/tasks/placement";
import { syncLinkedPeople, type LinkSync } from "@/server/connections/send";
import { syncHandoffs } from "@/server/connections/sync";
import { getUserContext } from "@/server/context";
import { resolvePersonId, resolveProjectId } from "./resolve";

/**
 * A failure carries a stable `code` (see `lib/tasks/errors.ts`; show it with `useTaskErrorMessage()`).
 * `error` repeats the code for older callers; it is never raw error text.
 */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: TaskErrorCode; code: TaskErrorCode };

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hhmm = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/);

const personLink = z.object({
  /** Existing person id, or omit and give `name` to find-or-create by name. */
  personId: z.uuid().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  role: z.enum(["related", "waiting_on"]).default("related"),
  followUpDate: isoDate.nullish(),
  /** When a removed link started (undo of an unlink), so "waiting since" survives it. */
  linkedAt: z.iso.datetime({ offset: true }).nullish(),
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
  /** Kanban column of the project (must belong to it); used by the board's "Add task". */
  boardColumnId: z.uuid().nullish(),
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

function failWith(code: TaskErrorCode): ActionResult<never> {
  return { ok: false, error: code, code };
}

function fail(error: unknown): ActionResult<never> {
  const code = taskErrorCode(error);
  if (code === "unknown" || code === "conflict") console.error(error);
  return failWith(code);
}

async function ownedTask(userId: string, id: string) {
  const task = await db.query.tasks.findFirst({ where: and(eq(tasks.id, id), eq(tasks.userId, userId)) });
  if (!task) throw new TaskActionError("not_found", "Task not found");
  return task;
}

/** Throws unless every meeting id belongs to the user. */
async function ownedMeetings(userId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return;
  const rows = await db
    .select({ id: meetings.id })
    .from(meetings)
    .where(and(eq(meetings.userId, userId), inArray(meetings.id, unique)));
  if (rows.length !== unique.length) throw new TaskActionError("not_found", "Meeting not found");
}

/** A board column of the user, optionally required to belong to `projectId`. */
async function ownedColumn(userId: string, id: string, projectId?: string | null) {
  const column = await db.query.projectColumns.findFirst({
    where: and(eq(projectColumns.id, id), eq(projectColumns.userId, userId)),
  });
  if (!column) throw new TaskActionError("not_found", "Column not found");
  if (projectId !== undefined && column.projectId !== projectId) throw new TaskActionError("invalid", "Column of another project");
  return column;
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

type ExistingLink = { personId: string; role: "related" | "waiting_on"; createdAt: Date };

/**
 * Links people to a task (upsert); returns their ids in order. Links in `existing` keep when they
 * started (`linkStartedAt`), so re-setting a task's people never resets "waiting since".
 */
async function linkPeople(
  userId: string,
  taskId: string,
  links: z.infer<typeof personLink>[],
  existing: ExistingLink[] = [],
) {
  const ids: string[] = [];
  const now = new Date();
  for (const link of links) {
    const personId = link.personId ?? (link.name ? await resolvePersonId(userId, link.name) : null);
    if (!personId || ids.includes(personId)) continue;
    ids.push(personId);
    const createdAt = linkStartedAt(
      existing.find((e) => e.personId === personId),
      link.role,
      now,
      link.linkedAt ? new Date(link.linkedAt) : null,
    );
    await db
      .insert(taskPeople)
      .values({ taskId, personId, role: link.role, followUpDate: link.followUpDate ?? null, createdAt })
      .onConflictDoUpdate({
        target: [taskPeople.taskId, taskPeople.personId],
        set: { role: link.role, followUpDate: link.followUpDate ?? null, createdAt },
      });
  }
  return ids;
}

// ── Actions ──────────────────────────────────────────────────────────────────

export async function createTask(input: CreateTaskInput): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    const data = createSchema.parse(input);
    const placement = placementPatch(data.placement ?? { kind: "inbox" }, ctx);
    const projectId = data.projectId ?? (data.projectName ? await resolveProjectId(ctx.userId, data.projectName) : null);
    const boardColumnId = data.boardColumnId
      ? (await ownedColumn(ctx.userId, data.boardColumnId, projectId)).id
      : null;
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
        boardColumnId,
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
    const current = await ownedTask(ctx.userId, id);
    const data = updateSchema.parse(patch);
    if (data.meetingId) await ownedMeetings(ctx.userId, [data.meetingId]);
    // A phase belongs to one project: leaving the project leaves the phase.
    const leavesProject = data.projectId !== undefined && data.projectId !== current.projectId;
    const [task] = await db
      .update(tasks)
      .set(leavesProject ? { ...data, phaseId: null } : data)
      .where(eq(tasks.id, id))
      .returning();
    return done(task!);
  } catch (e) {
    return fail(e);
  }
}

const moveOptions = z.object({ carryCount: z.number().int().min(0).max(CARRY_MAX).optional() }).optional();

/**
 * Move a task to a planning place (Today, a date, a week, Someday, …). Moving a leftover on counts
 * a carry-over (`lib/tasks/carry.ts`); undo passes the previous `carryCount` back.
 */
export async function moveTask(
  id: string,
  placement: Placement,
  options?: { carryCount?: number },
): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    const current = await ownedTask(ctx.userId, id);
    const opts = moveOptions.parse(options);
    const place = placementPatch(placementSchema.parse(placement), ctx, current);
    const carryCount = opts?.carryCount ?? carryAfterMove(current, place, ctx.today);
    const [task] = await db.update(tasks).set({ ...place, carryCount }).where(eq(tasks.id, id)).returning();
    return done(task!);
  } catch (e) {
    return fail(e);
  }
}

/**
 * "Keep" on a Someday check-in: marks the task as touched now (or at `at`, to undo a keep) without
 * changing anything else.
 */
export async function touchTask(id: string, at?: string): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    await ownedTask(ctx.userId, id);
    const when = z.iso.datetime({ offset: true }).optional().parse(at);
    const [task] = await db
      .update(tasks)
      .set({ updatedAt: when ? new Date(when) : new Date() })
      .where(eq(tasks.id, id))
      .returning();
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
      const place = placementPatch(parsed, ctx, current);
      const carryCount = carryAfterMove(current, place, ctx.today);
      await db.update(tasks).set({ ...place, carryCount }).where(eq(tasks.id, current.id));
    }
    return done(owned.length);
  } catch (e) {
    return fail(e);
  }
}

/**
 * What happened to a recurring task's series when its status changed: the next occurrence that was
 * created on completion (or already existed), or the id of the untouched one deleted on reopen.
 */
export type OccurrenceChange = { created?: Task; existing?: Task; removedId?: string };
export type TaskStatusResult = Task & { occurrence?: OccurrenceChange };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type OccurrenceCtx = { userId: string; today: string; weekStartsOn: number };

/** Serialises occurrence changes per series, so double clicks or retries never create two. */
async function lockSeries(tx: Tx, sourceId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`recurrence:${sourceId}`}))`);
}

function seriesOn(tx: Tx, userId: string, sourceId: string, date: string) {
  return tx.query.tasks.findMany({
    where: and(eq(tasks.userId, userId), eq(tasks.recurrenceSourceId, sourceId), eq(tasks.scheduledDate, date)),
  });
}

/** Creates the next occurrence of a completed recurring task (idempotent per series and day). */
async function createNextOccurrence(tx: Tx, ctx: OccurrenceCtx, task: Task): Promise<OccurrenceChange | undefined> {
  const plan = planNextOccurrence(task, ctx.today);
  if (!plan) return undefined;
  await lockSeries(tx, plan.sourceId);
  const existing = findExistingOccurrence(await seriesOn(tx, ctx.userId, plan.sourceId, plan.date), plan, task.id);
  if (existing) return { existing };

  // Rank just after the completed task (fractional keys compare by code point, hence "C").
  const byteRank = sql`${tasks.rank} collate "C"`;
  const [next] = await tx
    .select({ rank: tasks.rank })
    .from(tasks)
    .where(and(eq(tasks.userId, ctx.userId), gt(byteRank, task.rank), ne(tasks.id, task.id)))
    .orderBy(asc(byteRank))
    .limit(1);
  const copy = occurrenceCopy(task);
  const [created] = await tx
    .insert(tasks)
    .values({
      userId: ctx.userId,
      ...copy,
      ...placementPatch({ kind: "date", date: plan.date }, ctx),
      scheduledTime: copy.scheduledTime,
      recurrenceSourceId: plan.sourceId,
      rank: generateKeyBetween(task.rank, next && next.rank > task.rank ? next.rank : null),
    })
    .returning();

  const links = await tx.select().from(taskPeople).where(eq(taskPeople.taskId, task.id));
  if (links.length) {
    await tx
      .insert(taskPeople)
      .values(links.map((l) => ({ taskId: created!.id, personId: l.personId, role: l.role, followUpDate: null })))
      .onConflictDoNothing();
  }
  return { created: created! };
}

/** On reopen (undo), deletes the generated next occurrence if nobody touched it yet. */
async function removeNextOccurrence(tx: Tx, ctx: OccurrenceCtx, task: Task): Promise<OccurrenceChange | undefined> {
  const plan = planNextOccurrence(task, ctx.today);
  if (!plan) return undefined;
  await lockSeries(tx, plan.sourceId);
  const candidate = findExistingOccurrence(await seriesOn(tx, ctx.userId, plan.sourceId, plan.date), plan, task.id);
  if (!candidate || !isUntouchedOccurrence(candidate, task, plan)) return undefined;
  // Keep it when subtasks were added to it in the meantime.
  const [child] = await tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.userId, ctx.userId), eq(tasks.parentId, candidate.id)))
    .limit(1);
  if (child) return undefined;
  await tx.delete(tasks).where(eq(tasks.id, candidate.id));
  return { removedId: candidate.id };
}

/**
 * Complete / reopen / cancel. Completing a recurring task creates its next occurrence; reopening it
 * (undo) removes that occurrence again while it is untouched. See `TaskStatusResult.occurrence`.
 */
export async function setTaskStatus(
  id: string,
  status: "open" | "done" | "cancelled",
): Promise<ActionResult<TaskStatusResult>> {
  try {
    const ctx = await getUserContext();
    const current = await ownedTask(ctx.userId, id);
    const result = await db.transaction(async (tx): Promise<TaskStatusResult> => {
      const [task] = await tx
        .update(tasks)
        .set({
          status,
          completedAt: status === "done" ? (current.completedAt ?? new Date()) : null,
          carryCount: carryAfterStatus(current, status),
        })
        .where(eq(tasks.id, id))
        .returning();
      let occurrence: OccurrenceChange | undefined;
      if (status === "done" && !task!.parentId) occurrence = await createNextOccurrence(tx, ctx, task!);
      else if (status === "open" && current.status === "done") occurrence = await removeNextOccurrence(tx, ctx, current);
      return occurrence ? { ...task!, occurrence } : task!;
    });
    // A task someone sent you (or one you sent) tells the other side.
    if (current.status !== status) await syncHandoffs(ctx.userId, id, status);
    return done(result);
  } catch (e) {
    return fail(e);
  }
}

export const completeTask = async (id: string) => setTaskStatus(id, "done");
export const reopenTask = async (id: string) => setTaskStatus(id, "open");

/**
 * Moves a task to a column of its project's kanban board (`null` clears it: back to the first open
 * column). The done column completes the task, dragging a finished task out reopens it (through
 * `setTaskStatus`, so recurrence, handoffs and celebrations behave as everywhere). Undo passes the
 * previous column, `options.status` (the previous status) and `options.completedAt` back.
 */
export async function setBoardColumn(
  id: string,
  columnId: string | null,
  options?: { status?: "open" | "done"; completedAt?: string },
): Promise<ActionResult<TaskStatusResult>> {
  try {
    const ctx = await getUserContext();
    const current = await ownedTask(ctx.userId, id);
    const input = z
      .object({ columnId: z.uuid().nullable(), status: z.enum(["open", "done"]).optional(), completedAt: z.iso.datetime().optional() })
      .parse({ columnId, status: options?.status, completedAt: options?.completedAt });
    const column = input.columnId ? await ownedColumn(ctx.userId, input.columnId, current.projectId) : null;
    const status = input.status ?? statusAfterMove(current, column);
    const [task] = await db.update(tasks).set({ boardColumnId: column?.id ?? null }).where(eq(tasks.id, id)).returning();
    if (status && status !== current.status) {
      const res = await setTaskStatus(id, status);
      // Undo of "reopened": the task was finished at that time, not now.
      if (res.ok && status === "done" && input.completedAt) {
        await db.update(tasks).set({ completedAt: new Date(input.completedAt) }).where(eq(tasks.id, id));
        return { ...res, data: { ...res.data, completedAt: new Date(input.completedAt) } };
      }
      return res;
    }
    return done(task!);
  } catch (e) {
    return fail(e);
  }
}

/** Puts a task in a phase of its own project's timeline (or takes it out with null). */
export async function setTaskPhase(id: string, phaseId: string | null): Promise<ActionResult<string | null>> {
  try {
    const ctx = await getUserContext();
    const current = await ownedTask(ctx.userId, id);
    const wanted = z.uuid().nullable().parse(phaseId);
    if (wanted) {
      const phase = await db.query.projectPhases.findFirst({
        where: and(eq(projectPhases.id, wanted), eq(projectPhases.userId, ctx.userId)),
        columns: { projectId: true },
      });
      if (!phase) throw new TaskActionError("not_found", "Phase not found");
      if (!current.projectId || phase.projectId !== current.projectId) throw new TaskActionError("invalid", "Phase of another project");
    }
    await db.update(tasks).set({ phaseId: wanted }).where(eq(tasks.id, id));
    return done(wanted);
  } catch (e) {
    return fail(e);
  }
}

/** Undo of deleting a phase: puts the tasks it had back in it (only tasks still in the phase's project). */
export async function restoreTaskPhases(phaseId: string, taskIds: string[]): Promise<ActionResult<number>> {
  try {
    const ctx = await getUserContext();
    const id = z.uuid().parse(phaseId);
    const ids = z.array(z.uuid()).max(2000).parse(taskIds);
    const phase = await db.query.projectPhases.findFirst({
      where: and(eq(projectPhases.id, id), eq(projectPhases.userId, ctx.userId)),
      columns: { projectId: true },
    });
    if (!phase) throw new TaskActionError("not_found", "Phase not found");
    if (ids.length === 0) return done(0);
    const rows = await db
      .update(tasks)
      .set({ phaseId: id })
      .where(and(eq(tasks.userId, ctx.userId), eq(tasks.projectId, phase.projectId), inArray(tasks.id, ids), isNull(tasks.phaseId)))
      .returning({ id: tasks.id });
    return done(rows.length);
  } catch (e) {
    return fail(e);
  }
}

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
      if (count >= MAX_FOCUS && current.focusDate !== ctx.today) return failWith("focus_limit");
    }
    const today = placementPatch({ kind: "today" }, ctx, current);
    const patch = focused
      ? { ...today, focusDate: ctx.today, carryCount: carryAfterMove(current, today, ctx.today) }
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

/**
 * Set (replace) the people linked to a task. Linking a connected Pebble user sends them the task
 * as a request (the first one only); unlinking them takes back an unanswered one (`syncLinkedPeople`).
 */
export async function setTaskPeople(id: string, links: z.input<typeof personLink>[]): Promise<ActionResult<LinkSync>> {
  try {
    const ctx = await getUserContext();
    await ownedTask(ctx.userId, id);
    const parsed = z.array(personLink).parse(links);
    const before = await db
      .select({ personId: taskPeople.personId, role: taskPeople.role, createdAt: taskPeople.createdAt })
      .from(taskPeople)
      .where(eq(taskPeople.taskId, id));
    // Upsert instead of delete-and-reinsert: links that stay keep when they started.
    const linked = await linkPeople(ctx.userId, id, parsed, before);
    const removed = before.map((b) => b.personId).filter((p) => !linked.includes(p));
    if (removed.length) {
      await db.delete(taskPeople).where(and(eq(taskPeople.taskId, id), inArray(taskPeople.personId, removed)));
    }
    const added = linked.filter((p) => !before.some((b) => b.personId === p));
    return done(await syncLinkedPeople(ctx.userId, ctx.today, id, { added, removed }));
  } catch (e) {
    return fail(e);
  }
}

/**
 * Sets the meetings a task is attached to (several; separate from `tasks.meetingId`, the meeting it was
 * made from). The origin meeting is never stored here too. Meetings that stay keep their `createdAt`.
 * Never goes through connections: a task someone sends keeps no meetings.
 */
export async function setTaskMeetings(id: string, meetingIds: string[]): Promise<ActionResult<string[]>> {
  try {
    const ctx = await getUserContext();
    const task = await ownedTask(ctx.userId, id);
    const wanted = [...new Set(z.array(z.uuid()).max(200).parse(meetingIds))].filter((m) => m !== task.meetingId);
    await ownedMeetings(ctx.userId, wanted);
    if (wanted.length) {
      await db.insert(taskMeetings).values(wanted.map((meetingId) => ({ taskId: id, meetingId }))).onConflictDoNothing();
      await db.delete(taskMeetings).where(and(eq(taskMeetings.taskId, id), notInArray(taskMeetings.meetingId, wanted)));
    } else {
      await db.delete(taskMeetings).where(eq(taskMeetings.taskId, id));
    }
    return done(wanted);
  } catch (e) {
    return fail(e);
  }
}

/** Hard delete. Returns the deleted row so the client can offer undo via `restoreTask`. */
export async function deleteTask(id: string): Promise<ActionResult<Task>> {
  try {
    const ctx = await getUserContext();
    const task = await ownedTask(ctx.userId, id);
    await syncHandoffs(ctx.userId, id, "deleted");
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
