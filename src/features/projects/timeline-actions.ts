"use server";

/**
 * Timeline (Gantt) mutations of a project: phases, milestones and finish-to-start dependencies.
 * Always scoped to the signed-in user via `getUserContext()`. Moving a phase later pushes its dependents
 * along; the move and every push commit in one transaction and the result carries everything that
 * changed plus the change that undoes it. Assigning a task to a phase is `setTaskPhase` in
 * `server/tasks/actions.ts` (the only writer of tasks).
 */
import { and, eq, inArray, max, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { phaseDependencies, projectMilestones, projectPhases, projects, tasks } from "@/db/schema";
import { taskErrorCode, TaskActionError, type TaskErrorCode } from "@/lib/tasks/errors";
import { getUserContext } from "@/server/context";
import { PROJECT_COLORS } from "./lib/colors";
import {
  checkDependency,
  cleanName,
  invertChange,
  isISODate,
  MAX_DAY,
  MAX_MILESTONES,
  MAX_PHASES,
  MIN_DAY,
  normalizeRange,
  type PhaseOrder,
  planDependency,
  planPhaseChange,
  type TimelineChange,
  type TimelineDependency,
  type TimelineMilestone,
  type TimelineModel,
  type TimelinePhase,
} from "./lib/timeline";

export type TimelineErrorCode = TaskErrorCode | "cycle" | "duplicate" | "too_many";
export type TimelineResult<T = undefined> = { ok: true; data: T } | { ok: false; error: TimelineErrorCode };

/** A change plus what undoes it (one undo reverts a move and every phase it pushed). */
export type ChangeResult = { change: TimelineChange; undo: TimelineChange };

/** Everything needed to bring a deleted phase back. */
export type PhaseSnapshot = {
  phase: TimelinePhase & { projectId: string };
  dependencies: TimelineDependency[];
  milestoneIds: string[];
  taskIds: string[];
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const uuid = z.uuid();
const day = z.string().refine((v) => isISODate(v) && v >= MIN_DAY && v <= MAX_DAY, "invalid day");
const color = z.enum(PROJECT_COLORS);
const name = z.string().transform((v, ctx) => {
  const clean = cleanName(v);
  if (!clean) ctx.addIssue({ code: "custom", message: "empty" });
  return clean ?? "";
});
const rangeInput = z.object({ startDate: day, endDate: day });
const changeInput = z.object({
  phases: z.array(z.object({ id: uuid, startDate: day, endDate: day })).max(MAX_PHASES),
  milestones: z.array(z.object({ id: uuid, date: day })).max(MAX_MILESTONES),
});

function ok<T>(data: T): TimelineResult<T> {
  revalidatePath("/", "layout");
  return { ok: true, data };
}

function fail(error: unknown): TimelineResult<never> {
  if (error instanceof TimelineError) return { ok: false, error: error.code };
  const code = taskErrorCode(error);
  if (code === "unknown" || code === "conflict") console.error(error);
  return { ok: false, error: code };
}

class TimelineError extends Error {
  constructor(readonly code: "cycle" | "duplicate" | "too_many") {
    super(code);
  }
}

async function ownedProject(userId: string, projectId: string) {
  const project = await db.query.projects.findFirst({
    where: and(eq(projects.id, uuid.parse(projectId)), eq(projects.userId, userId)),
    columns: { id: true },
  });
  if (!project) throw new TaskActionError("not_found", "Project not found");
  return project;
}

async function ownedPhase(userId: string, id: string) {
  const phase = await db.query.projectPhases.findFirst({
    where: and(eq(projectPhases.id, uuid.parse(id)), eq(projectPhases.userId, userId)),
  });
  if (!phase) throw new TaskActionError("not_found", "Phase not found");
  return phase;
}

async function ownedMilestone(userId: string, id: string) {
  const milestone = await db.query.projectMilestones.findFirst({
    where: and(eq(projectMilestones.id, uuid.parse(id)), eq(projectMilestones.userId, userId)),
  });
  if (!milestone) throw new TaskActionError("not_found", "Milestone not found");
  return milestone;
}

/** The milestone's phase, which must belong to the same project (and user). */
async function phaseOfProject(userId: string, projectId: string, phaseId: string | null | undefined) {
  if (!phaseId) return null;
  const phase = await ownedPhase(userId, phaseId);
  if (phase.projectId !== projectId) throw new TaskActionError("invalid", "Phase of another project");
  return phase.id;
}

/** Serialises changes to one project's timeline so concurrent moves can't interleave their pushes. */
async function lockProject(tx: Tx, projectId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`timeline:${projectId}`}))`);
}

const toPhase = (p: typeof projectPhases.$inferSelect): TimelinePhase => ({
  id: p.id,
  name: p.name,
  startDate: p.startDate,
  endDate: p.endDate,
  color: p.color,
  position: p.position,
});

const toMilestone = (m: typeof projectMilestones.$inferSelect): TimelineMilestone => ({
  id: m.id,
  name: m.name,
  date: m.date,
  phaseId: m.phaseId,
});

async function loadModel(tx: Tx, userId: string, projectId: string): Promise<TimelineModel> {
  const [phases, milestones, deps] = await Promise.all([
    tx.select().from(projectPhases).where(and(eq(projectPhases.userId, userId), eq(projectPhases.projectId, projectId))),
    tx
      .select()
      .from(projectMilestones)
      .where(and(eq(projectMilestones.userId, userId), eq(projectMilestones.projectId, projectId))),
    tx
      .select({ phaseId: phaseDependencies.phaseId, dependsOnId: phaseDependencies.dependsOnId })
      .from(phaseDependencies)
      .innerJoin(projectPhases, eq(projectPhases.id, phaseDependencies.phaseId))
      .where(and(eq(phaseDependencies.userId, userId), eq(projectPhases.projectId, projectId))),
  ]);
  return { phases: phases.map(toPhase), milestones: milestones.map(toMilestone), dependencies: deps };
}

async function writeChange(tx: Tx, userId: string, change: TimelineChange) {
  for (const p of change.phases) {
    await tx
      .update(projectPhases)
      .set({ startDate: p.startDate, endDate: p.endDate })
      .where(and(eq(projectPhases.id, p.id), eq(projectPhases.userId, userId)));
  }
  for (const m of change.milestones) {
    await tx
      .update(projectMilestones)
      .set({ date: m.date })
      .where(and(eq(projectMilestones.id, m.id), eq(projectMilestones.userId, userId)));
  }
}

// ── Phases ───────────────────────────────────────────────────────────────────

export async function addPhase(
  projectId: string,
  input: { name: string; startDate: string; endDate: string; color: string },
): Promise<TimelineResult<TimelinePhase>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, projectId);
    const data = z.object({ name, color, ...rangeInput.shape }).parse(input);
    const range = normalizeRange(data);
    const phase = await db.transaction(async (tx) => {
      await lockProject(tx, project.id);
      const [{ count, last } = { count: 0, last: null }] = await tx
        .select({ count: sql<number>`count(*)::int`, last: max(projectPhases.position) })
        .from(projectPhases)
        .where(and(eq(projectPhases.userId, ctx.userId), eq(projectPhases.projectId, project.id)));
      if (count >= MAX_PHASES) throw new TimelineError("too_many");
      const [row] = await tx
        .insert(projectPhases)
        .values({
          userId: ctx.userId,
          projectId: project.id,
          name: data.name,
          color: data.color,
          ...range,
          position: (last ?? -1) + 1,
        })
        .returning();
      return toPhase(row!);
    });
    return ok(phase);
  } catch (e) {
    return fail(e);
  }
}

/** Renames and/or recolours a phase. Returns the previous values for undo. */
export async function updatePhase(
  id: string,
  patch: { name?: string; color?: string },
): Promise<TimelineResult<{ name: string; color: string }>> {
  try {
    const ctx = await getUserContext();
    const current = await ownedPhase(ctx.userId, id);
    const data = z.object({ name: name.optional(), color: color.optional() }).parse(patch);
    await db
      .update(projectPhases)
      .set({ ...(data.name ? { name: data.name } : {}), ...(data.color ? { color: data.color } : {}) })
      .where(and(eq(projectPhases.id, current.id), eq(projectPhases.userId, ctx.userId)));
    return ok({ name: current.name, color: current.color });
  } catch (e) {
    return fail(e);
  }
}

/** Moves or resizes a phase; dependents that would start too early are pushed along, all in one transaction. */
export async function setPhaseDates(
  id: string,
  next: { startDate: string; endDate: string },
): Promise<TimelineResult<ChangeResult>> {
  try {
    const ctx = await getUserContext();
    const phase = await ownedPhase(ctx.userId, id);
    const range = rangeInput.parse(next);
    const result = await db.transaction(async (tx) => {
      await lockProject(tx, phase.projectId);
      const model = await loadModel(tx, ctx.userId, phase.projectId);
      const change = planPhaseChange(model, phase.id, range);
      if (!change) throw new TaskActionError("not_found", "Phase not found");
      await writeChange(tx, ctx.userId, change);
      return { change, undo: invertChange(model, change) };
    });
    return ok(result);
  } catch (e) {
    return fail(e);
  }
}

/**
 * Sets the row order of a project's phases. Returns the previous order (for undo, which is this same
 * action again). Only phases of this project are touched.
 */
export async function setPhaseOrder(projectId: string, order: PhaseOrder[]): Promise<TimelineResult<PhaseOrder[]>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, projectId);
    const data = z.array(z.object({ id: uuid, position: z.number().int().min(0).max(10_000) })).max(MAX_PHASES).parse(order);
    const previous = await db.transaction(async (tx) => {
      await lockProject(tx, project.id);
      const rows = await tx
        .select({ id: projectPhases.id, position: projectPhases.position })
        .from(projectPhases)
        .where(and(eq(projectPhases.userId, ctx.userId), eq(projectPhases.projectId, project.id)));
      const mine = new Set(rows.map((r) => r.id));
      for (const o of data) {
        if (!mine.has(o.id)) continue;
        await tx
          .update(projectPhases)
          .set({ position: o.position })
          .where(and(eq(projectPhases.id, o.id), eq(projectPhases.userId, ctx.userId)));
      }
      return rows.filter((r) => data.some((o) => o.id === r.id));
    });
    return ok(previous);
  } catch (e) {
    return fail(e);
  }
}

/** Puts phases and milestones back to exact dates (undo of a move, or of adding a dependency). */
export async function restoreTimeline(projectId: string, change: TimelineChange): Promise<TimelineResult> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, projectId);
    const data = changeInput.parse(change);
    await db.transaction(async (tx) => {
      await lockProject(tx, project.id);
      await writeChange(tx, ctx.userId, {
        phases: data.phases.map((p) => ({ id: p.id, ...normalizeRange(p) })),
        milestones: data.milestones,
      });
    });
    return ok(undefined);
  } catch (e) {
    return fail(e);
  }
}

/** Deletes a phase. Its milestones stay (unattached), its tasks stay in the project; the snapshot brings it all back. */
export async function deletePhase(id: string): Promise<TimelineResult<PhaseSnapshot>> {
  try {
    const ctx = await getUserContext();
    const phase = await ownedPhase(ctx.userId, id);
    const snapshot = await db.transaction(async (tx) => {
      await lockProject(tx, phase.projectId);
      const [deps, ms, ts] = await Promise.all([
        tx
          .select({ phaseId: phaseDependencies.phaseId, dependsOnId: phaseDependencies.dependsOnId })
          .from(phaseDependencies)
          .where(and(eq(phaseDependencies.userId, ctx.userId), or(eq(phaseDependencies.phaseId, phase.id), eq(phaseDependencies.dependsOnId, phase.id)))),
        tx
          .select({ id: projectMilestones.id })
          .from(projectMilestones)
          .where(and(eq(projectMilestones.userId, ctx.userId), eq(projectMilestones.phaseId, phase.id))),
        tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.userId, ctx.userId), eq(tasks.phaseId, phase.id))),
      ]);
      await tx.delete(projectPhases).where(and(eq(projectPhases.id, phase.id), eq(projectPhases.userId, ctx.userId)));
      return {
        phase: { ...toPhase(phase), projectId: phase.projectId },
        dependencies: deps,
        milestoneIds: ms.map((m) => m.id),
        taskIds: ts.map((t) => t.id),
      } satisfies PhaseSnapshot;
    });
    return ok(snapshot);
  } catch (e) {
    return fail(e);
  }
}

/** Undo of `deletePhase`: the phase comes back with its id, links, milestones and task assignments. */
export async function restorePhase(snapshot: PhaseSnapshot): Promise<TimelineResult<TimelinePhase>> {
  try {
    const ctx = await getUserContext();
    const data = z
      .object({
        phase: z.object({ id: uuid, projectId: uuid, name, color, ...rangeInput.shape, position: z.number().int().min(0).max(10_000) }),
        dependencies: z.array(z.object({ phaseId: uuid, dependsOnId: uuid })).max(MAX_PHASES * 2),
        milestoneIds: z.array(uuid).max(MAX_MILESTONES),
        taskIds: z.array(uuid).max(2000),
      })
      .parse(snapshot);
    const project = await ownedProject(ctx.userId, data.phase.projectId);
    const phase = await db.transaction(async (tx) => {
      await lockProject(tx, project.id);
      const [row] = await tx
        .insert(projectPhases)
        .values({ ...data.phase, ...normalizeRange(data.phase), userId: ctx.userId })
        .returning();
      // Links only come back when both phases still exist (and still don't close a loop).
      const model = await loadModel(tx, ctx.userId, project.id);
      let deps = model.dependencies;
      for (const d of data.dependencies) {
        if (!model.phases.some((p) => p.id === d.phaseId) || !model.phases.some((p) => p.id === d.dependsOnId)) continue;
        if (!checkDependency(deps, d.phaseId, d.dependsOnId).ok) continue;
        await tx.insert(phaseDependencies).values({ userId: ctx.userId, ...d }).onConflictDoNothing();
        deps = [...deps, d];
      }
      if (data.milestoneIds.length) {
        await tx
          .update(projectMilestones)
          .set({ phaseId: row!.id })
          .where(and(eq(projectMilestones.userId, ctx.userId), eq(projectMilestones.projectId, project.id), inArray(projectMilestones.id, data.milestoneIds)));
      }
      return toPhase(row!);
    });
    return ok(phase);
  } catch (e) {
    return fail(e);
  }
}

// ── Dependencies ─────────────────────────────────────────────────────────────

/** "`phaseId` starts after `dependsOnId`". A loop fails with `cycle`; a phase that now starts too early is pushed. */
export async function addDependency(phaseId: string, dependsOnId: string): Promise<TimelineResult<ChangeResult>> {
  try {
    const ctx = await getUserContext();
    const phase = await ownedPhase(ctx.userId, phaseId);
    const other = await ownedPhase(ctx.userId, dependsOnId);
    if (phase.projectId !== other.projectId) throw new TaskActionError("invalid", "Phases of different projects");
    const result = await db.transaction(async (tx) => {
      await lockProject(tx, phase.projectId);
      const model = await loadModel(tx, ctx.userId, phase.projectId);
      const verdict = checkDependency(model.dependencies, phase.id, other.id);
      if (!verdict.ok) {
        if (verdict.reason === "duplicate") throw new TimelineError("duplicate");
        throw new TimelineError("cycle");
      }
      await tx.insert(phaseDependencies).values({ userId: ctx.userId, phaseId: phase.id, dependsOnId: other.id });
      const change = planDependency(model, phase.id, other.id);
      await writeChange(tx, ctx.userId, change);
      return { change, undo: invertChange(model, change) };
    });
    return ok(result);
  } catch (e) {
    return fail(e);
  }
}

/** Removes a link; `restore` (the undo of the `addDependency` that made it) puts pushed phases back too. */
export async function removeDependency(
  phaseId: string,
  dependsOnId: string,
  restore?: TimelineChange,
): Promise<TimelineResult> {
  try {
    const ctx = await getUserContext();
    const phase = await ownedPhase(ctx.userId, phaseId);
    const data = restore ? changeInput.parse(restore) : null;
    await db.transaction(async (tx) => {
      await lockProject(tx, phase.projectId);
      await tx
        .delete(phaseDependencies)
        .where(
          and(
            eq(phaseDependencies.userId, ctx.userId),
            eq(phaseDependencies.phaseId, phase.id),
            eq(phaseDependencies.dependsOnId, uuid.parse(dependsOnId)),
          ),
        );
      if (data) {
        await writeChange(tx, ctx.userId, {
          phases: data.phases.map((p) => ({ id: p.id, ...normalizeRange(p) })),
          milestones: data.milestones,
        });
      }
    });
    return ok(undefined);
  } catch (e) {
    return fail(e);
  }
}

// ── Milestones ───────────────────────────────────────────────────────────────

export async function addMilestone(
  projectId: string,
  input: { name: string; date: string; phaseId?: string | null },
): Promise<TimelineResult<TimelineMilestone>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, projectId);
    const data = z.object({ name, date: day, phaseId: uuid.nullish() }).parse(input);
    const phaseId = await phaseOfProject(ctx.userId, project.id, data.phaseId);
    const row = await db.transaction(async (tx) => {
      await lockProject(tx, project.id);
      const [{ count } = { count: 0 }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(projectMilestones)
        .where(and(eq(projectMilestones.userId, ctx.userId), eq(projectMilestones.projectId, project.id)));
      if (count >= MAX_MILESTONES) throw new TimelineError("too_many");
      const [created] = await tx
        .insert(projectMilestones)
        .values({ userId: ctx.userId, projectId: project.id, name: data.name, date: data.date, phaseId })
        .returning();
      return created!;
    });
    return ok(toMilestone(row));
  } catch (e) {
    return fail(e);
  }
}

/** Renames, re-dates or re-attaches a milestone. Returns the previous values for undo. */
export async function updateMilestone(
  id: string,
  patch: { name?: string; date?: string; phaseId?: string | null },
): Promise<TimelineResult<TimelineMilestone>> {
  try {
    const ctx = await getUserContext();
    const current = await ownedMilestone(ctx.userId, id);
    const data = z.object({ name: name.optional(), date: day.optional(), phaseId: uuid.nullish() }).parse(patch);
    const set: Partial<typeof projectMilestones.$inferInsert> = {};
    if (data.name) set.name = data.name;
    if (data.date) set.date = data.date;
    if (patch.phaseId !== undefined) set.phaseId = await phaseOfProject(ctx.userId, current.projectId, data.phaseId);
    if (Object.keys(set).length) {
      await db
        .update(projectMilestones)
        .set(set)
        .where(and(eq(projectMilestones.id, current.id), eq(projectMilestones.userId, ctx.userId)));
    }
    return ok(toMilestone(current));
  } catch (e) {
    return fail(e);
  }
}

export async function deleteMilestone(id: string): Promise<TimelineResult<TimelineMilestone & { projectId: string }>> {
  try {
    const ctx = await getUserContext();
    const current = await ownedMilestone(ctx.userId, id);
    await db.delete(projectMilestones).where(and(eq(projectMilestones.id, current.id), eq(projectMilestones.userId, ctx.userId)));
    return ok({ ...toMilestone(current), projectId: current.projectId });
  } catch (e) {
    return fail(e);
  }
}

export async function restoreMilestone(
  milestone: TimelineMilestone & { projectId: string },
): Promise<TimelineResult<TimelineMilestone>> {
  try {
    const ctx = await getUserContext();
    const data = z.object({ id: uuid, projectId: uuid, name, date: day, phaseId: uuid.nullable() }).parse(milestone);
    const project = await ownedProject(ctx.userId, data.projectId);
    // The phase may be gone by now: the milestone then comes back unattached.
    const phase = data.phaseId
      ? await db.query.projectPhases.findFirst({
          where: and(eq(projectPhases.id, data.phaseId), eq(projectPhases.userId, ctx.userId), eq(projectPhases.projectId, project.id)),
          columns: { id: true },
        })
      : null;
    const [row] = await db
      .insert(projectMilestones)
      .values({ id: data.id, userId: ctx.userId, projectId: project.id, name: data.name, date: data.date, phaseId: phase?.id ?? null })
      .returning();
    return ok(toMilestone(row!));
  } catch (e) {
    return fail(e);
  }
}

// ── Task detail ──────────────────────────────────────────────────────────────

/** For the task detail's Phase field: the project's phases and the one the task is in (nothing without a project). */
export async function loadTaskPhases(
  taskId: string,
): Promise<TimelineResult<{ phaseId: string | null; phases: { id: string; name: string; color: string }[] }>> {
  try {
    const ctx = await getUserContext();
    const task = await db.query.tasks.findFirst({
      where: and(eq(tasks.id, uuid.parse(taskId)), eq(tasks.userId, ctx.userId)),
      columns: { projectId: true, phaseId: true },
    });
    if (!task) throw new TaskActionError("not_found", "Task not found");
    if (!task.projectId) return { ok: true, data: { phaseId: null, phases: [] } };
    const phases = await db
      .select({ id: projectPhases.id, name: projectPhases.name, color: projectPhases.color })
      .from(projectPhases)
      .where(and(eq(projectPhases.userId, ctx.userId), eq(projectPhases.projectId, task.projectId)))
      .orderBy(projectPhases.position, projectPhases.startDate);
    return { ok: true, data: { phaseId: task.phaseId, phases } };
  } catch (e) {
    return fail(e);
  }
}
