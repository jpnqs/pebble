"use server";

/**
 * Project and decision mutations (plus a read-only option list for pickers).
 * Every action is scoped to the signed-in user via `getUserContext()` and revalidates the app layout.
 * Tasks are never written here: they keep existing with `projectId = null` when a project is deleted
 * (FK `on delete set null`), and undo re-links them through the task actions.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { taskErrorCode } from "@/lib/tasks/errors";
import { db } from "@/db";
import { decisions, meetings, projects, tasks, type Decision, type Project } from "@/db/schema";
import type { AiResult } from "@/lib/ai/models";
import { notesFingerprint } from "@/lib/ai/fingerprint";
import { askClaude } from "@/server/ai/claude";
import { getAiConfig } from "@/server/ai/config";
import { getUserContext } from "@/server/context";
import { updateTask } from "@/server/tasks/actions";
import { PROJECT_SYSTEM, projectPrompt, projectSummarySchema, toDecisionSuggestions, type DecisionSuggestion } from "./lib/ai";
import { DECISION_STATUSES, PROJECT_COLORS, PROJECT_STATUSES } from "./lib/colors";
import type { DecisionView, ProjectOption } from "./lib/types";
import { listProjectOptionsFor, toDecisionView } from "./queries";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const name = z.string().trim().min(1).max(120);
const color = z.enum(PROJECT_COLORS);
const status = z.enum(PROJECT_STATUSES);

const projectPatch = z
  .object({ name, color, status, notes: z.string().max(100_000) })
  .partial()
  .strict();
export type ProjectPatch = z.input<typeof projectPatch>;

const decisionInput = z
  .object({
    title: z.string().trim().min(1).max(300),
    context: z.string().max(20_000),
    decision: z.string().max(20_000),
    status: z.enum(DECISION_STATUSES),
    decidedAt: isoDate.nullable(),
  })
  .strict();
export type DecisionInput = z.input<typeof decisionInput>;

function done<T>(data: T): ActionResult<T> {
  revalidatePath("/", "layout");
  return { ok: true, data };
}

/** Never sends raw error text to the client: a stable code (lib/tasks/errors.ts) instead. */
function fail(error: unknown): ActionResult<never> {
  if (!(error instanceof z.ZodError)) console.error(error);
  return { ok: false, error: taskErrorCode(error) };
}

const toOption = (p: Project): ProjectOption => ({ id: p.id, name: p.name, color: p.color, status: p.status });

async function ownedProject(userId: string, id: string) {
  const project = await db.query.projects.findFirst({
    where: and(eq(projects.id, z.uuid().parse(id)), eq(projects.userId, userId)),
  });
  if (!project) throw new Error("not_found");
  return project;
}

async function ownedDecision(userId: string, id: string) {
  const row = await db.query.decisions.findFirst({
    where: and(eq(decisions.id, z.uuid().parse(id)), eq(decisions.userId, userId)),
  });
  if (!row) throw new Error("not_found");
  return row;
}

/** A decision with its meeting's title (for "from {meeting}"). */
async function decisionView(row: Decision) {
  if (!row.meetingId) return toDecisionView(row);
  const meeting = await db.query.meetings.findFirst({ where: eq(meetings.id, row.meetingId), columns: { title: true } });
  return toDecisionView(row, meeting?.title);
}

/** The meeting a restored decision came from, if it still exists and belongs to the user. */
async function ownedMeetingId(userId: string, id: string | null | undefined) {
  if (!id) return null;
  const meeting = await db.query.meetings.findFirst({
    where: and(eq(meetings.id, z.uuid().parse(id)), eq(meetings.userId, userId)),
    columns: { id: true },
  });
  return meeting?.id ?? null;
}

// ── Reads ────────────────────────────────────────────────────────────────────

/** All projects (any status) in manual order, for pickers and palette commands. */
export async function listProjectOptions(): Promise<ProjectOption[]> {
  const ctx = await getUserContext();
  return listProjectOptionsFor(ctx);
}

// ── Projects ─────────────────────────────────────────────────────────────────

/** Create a project at the end of the list. */
export async function createProject(input: {
  name: string;
  color?: string;
  status?: string;
}): Promise<ActionResult<ProjectOption>> {
  try {
    const ctx = await getUserContext();
    const data = z.object({ name, color: color.optional(), status: status.optional() }).parse(input);
    const [last] = await db
      .select({ rank: projects.rank })
      .from(projects)
      .where(eq(projects.userId, ctx.userId))
      .orderBy(desc(projects.rank))
      .limit(1);
    const [created] = await db
      .insert(projects)
      .values({ userId: ctx.userId, ...data, rank: generateKeyBetween(last?.rank ?? null, null) })
      .returning();
    return done(toOption(created!));
  } catch (e) {
    return fail(e);
  }
}

/** Edit name, color, status or notes. */
export async function updateProject(id: string, patch: ProjectPatch): Promise<ActionResult<ProjectOption>> {
  try {
    const ctx = await getUserContext();
    const data = projectPatch.parse(patch);
    const project = await ownedProject(ctx.userId, id);
    if (Object.keys(data).length === 0) return { ok: true, data: toOption(project) };
    const [updated] = await db.update(projects).set(data).where(eq(projects.id, project.id)).returning();
    return done(toOption(updated!));
  } catch (e) {
    return fail(e);
  }
}

/** Place `id` between two neighbours (either may be null for start/end). Returns the new rank. */
export async function reorderProject(
  id: string,
  beforeId: string | null,
  afterId: string | null,
): Promise<ActionResult<string>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, id);
    const [before, after] = await Promise.all([
      beforeId ? ownedProject(ctx.userId, beforeId) : null,
      afterId ? ownedProject(ctx.userId, afterId) : null,
    ]);
    let lo = before?.rank ?? null;
    let hi = after?.rank ?? null;
    if (lo && hi && lo >= hi) [lo, hi] = [hi, lo];
    const rank = generateKeyBetween(lo, hi === lo ? null : hi);
    await db.update(projects).set({ rank }).where(eq(projects.id, project.id));
    return done(rank);
  } catch (e) {
    return fail(e);
  }
}

/** What `deleteProject` removed, so `restoreProject` can put it back (undo). */
export type DeletedProject = {
  project: Project;
  decisions: DecisionView[];
  taskIds: string[];
};

/** Delete a project and its decisions. Its tasks stay (without a project). */
export async function deleteProject(id: string): Promise<ActionResult<DeletedProject>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, id);
    const [linked, logged] = await Promise.all([
      db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.userId, ctx.userId), eq(tasks.projectId, project.id))),
      db.select().from(decisions).where(eq(decisions.projectId, project.id)),
    ]);
    await db.delete(projects).where(eq(projects.id, project.id));
    return done({ project, decisions: logged.map((d) => toDecisionView(d)), taskIds: linked.map((t) => t.id) });
  } catch (e) {
    return fail(e);
  }
}

/** Undo for `deleteProject`: re-insert the project and its decisions and re-link its tasks. */
export async function restoreProject(snapshot: DeletedProject): Promise<ActionResult<ProjectOption>> {
  try {
    const ctx = await getUserContext();
    const p = snapshot.project;
    const [restored] = await db
      .insert(projects)
      .values({
        id: z.uuid().parse(p.id),
        userId: ctx.userId,
        name: name.parse(p.name),
        color: color.catch("sage").parse(p.color),
        status: status.parse(p.status),
        notes: z.string().parse(p.notes),
        rank: z.string().min(1).parse(p.rank),
        createdAt: new Date(p.createdAt),
      })
      .onConflictDoNothing()
      .returning();
    if (!restored) throw new Error("conflict");
    if (snapshot.decisions.length > 0) {
      const meetingIds = await Promise.all(snapshot.decisions.map((d) => ownedMeetingId(ctx.userId, d.meeting?.id)));
      await db.insert(decisions).values(
        snapshot.decisions.map((d, i) => ({
          id: z.uuid().parse(d.id),
          userId: ctx.userId,
          projectId: restored.id,
          ...decisionInput.parse({
            title: d.title,
            context: d.context,
            decision: d.decision,
            status: d.status,
            decidedAt: d.decidedAt,
          }),
          meetingId: meetingIds[i] ?? null,
          createdAt: new Date(d.createdAt),
        })),
      ).onConflictDoNothing();
    }
    // Re-link tasks through the task actions (the only writer of tasks); each checks ownership.
    const ids = z.array(z.uuid()).max(5000).parse(snapshot.taskIds);
    if (ids.length > 0) {
      const still = await db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.userId, ctx.userId), inArray(tasks.id, ids)));
      for (const t of still) await updateTask(t.id, { projectId: restored.id });
    }
    return done(toOption(restored));
  } catch (e) {
    return fail(e);
  }
}

// ── Decisions ────────────────────────────────────────────────────────────────

export async function createDecision(projectId: string, input: DecisionInput): Promise<ActionResult<DecisionView>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, projectId);
    const data = decisionInput.parse(input);
    const [row] = await db
      .insert(decisions)
      .values({ userId: ctx.userId, projectId: project.id, ...data })
      .returning();
    return done(await decisionView(row!));
  } catch (e) {
    return fail(e);
  }
}

export async function updateDecision(id: string, patch: Partial<DecisionInput>): Promise<ActionResult<DecisionView>> {
  try {
    const ctx = await getUserContext();
    const existing = await ownedDecision(ctx.userId, id);
    const data = decisionInput.partial().parse(patch);
    const [row] = await db.update(decisions).set(data).where(eq(decisions.id, existing.id)).returning();
    return done(await decisionView(row!));
  } catch (e) {
    return fail(e);
  }
}

/** Hard delete; returns the row so the client can offer undo via `restoreDecision`. */
export async function deleteDecision(id: string): Promise<ActionResult<DecisionView>> {
  try {
    const ctx = await getUserContext();
    const existing = await ownedDecision(ctx.userId, id);
    await db.delete(decisions).where(eq(decisions.id, existing.id));
    return done(await decisionView(existing));
  } catch (e) {
    return fail(e);
  }
}

export async function restoreDecision(view: DecisionView): Promise<ActionResult<DecisionView>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, view.projectId);
    const data = decisionInput.parse({
      title: view.title,
      context: view.context,
      decision: view.decision,
      status: view.status,
      decidedAt: view.decidedAt,
    });
    const [row] = await db
      .insert(decisions)
      .values({
        id: z.uuid().parse(view.id),
        userId: ctx.userId,
        projectId: project.id,
        ...data,
        meetingId: await ownedMeetingId(ctx.userId, view.meeting?.id),
        createdAt: new Date(view.createdAt),
      })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new Error("conflict");
    return done(await decisionView(row));
  } catch (e) {
    return fail(e);
  }
}

// ── AI (the user's own key; model: Settings → "projects") ────────────────────

/**
 * One request: a short summary of the notes (saved on the project) plus decisions worth logging
 * (suggestions only; the user adds the ones they want). `notesNow` is the editor's latest text.
 */
export async function summarizeProject(
  projectId: string,
  notesNow?: string,
): Promise<AiResult<{ summary: string; notesHash: string; decisions: DecisionSuggestion[] }>> {
  const id = z.uuid().safeParse(projectId);
  if (!id.success) return { ok: false, error: "failed" };
  const ctx = await getUserContext();
  const project = await db.query.projects.findFirst({
    where: and(eq(projects.id, id.data), eq(projects.userId, ctx.userId)),
  });
  if (!project) return { ok: false, error: "failed" };
  const ai = await getAiConfig(ctx.userId);
  if (!ai.apiKey) return { ok: false, error: "no_key" };
  const notes = (typeof notesNow === "string" ? notesNow : project.notes).slice(0, 100_000);
  if (!notes.trim()) return { ok: false, error: "empty" };
  const logged = await db
    .select({ title: decisions.title })
    .from(decisions)
    .where(and(eq(decisions.projectId, project.id), eq(decisions.userId, ctx.userId)));

  const result = await askClaude({
    apiKey: ai.apiKey,
    model: ai.projectsModel,
    effort: "low",
    maxTokens: 4000,
    system: PROJECT_SYSTEM,
    prompt: projectPrompt({ name: project.name, notes, logged: logged.map((d) => d.title) }),
    schema: projectSummarySchema,
  });
  if (!result.ok) return result;
  const summary = result.data.overview.trim().slice(0, 5000);
  if (!summary) return { ok: false, error: "empty" };
  const notesHash = notesFingerprint(notes);
  await db
    .update(projects)
    .set({ summary, summaryNotesHash: notesHash })
    .where(and(eq(projects.id, project.id), eq(projects.userId, ctx.userId)));
  revalidatePath("/", "layout");
  return {
    ok: true,
    data: { summary, notesHash, decisions: toDecisionSuggestions(result.data.decisions, logged.map((d) => d.title)) },
  };
}

/** Sets or clears the saved project summary (for "Remove" and its undo). */
export async function setProjectSummary(
  projectId: string,
  summary: string | null,
  notesHash: string | null = null,
): Promise<ActionResult<null>> {
  try {
    const ctx = await getUserContext();
    const project = await ownedProject(ctx.userId, projectId);
    const value = summary === null ? null : z.string().max(5000).parse(summary);
    const hash = value === null ? null : z.string().max(40).nullable().parse(notesHash);
    await db
      .update(projects)
      .set({ summary: value, summaryNotesHash: hash })
      .where(and(eq(projects.id, project.id), eq(projects.userId, ctx.userId)));
    return done(null);
  } catch (e) {
    return fail(e);
  }
}
