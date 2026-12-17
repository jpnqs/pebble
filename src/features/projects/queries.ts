import "server-only";
/**
 * Project reads for server components. NOT server actions (they take a context with a userId),
 * so never re-export them from a "use server" module.
 */
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  decisions,
  meetings,
  phaseDependencies,
  projectColumns,
  projectMilestones,
  projectPhases,
  projects,
  tasks,
  type Decision,
} from "@/db/schema";
import type { TimelineModel, TimelineTask } from "./lib/timeline";
import type { BoardColumn } from "./lib/board";
import { todayIn } from "@/lib/dates";
import type { UserContext } from "@/server/context";
import { quietDays } from "./lib/touched";
import type { DecisionView, ProjectOption, ProjectSummary } from "./lib/types";

type Ctx = Pick<UserContext, "userId">;

/** Every project of the user (any status), in manual order. */
export async function listProjectOptionsFor(ctx: Ctx): Promise<ProjectOption[]> {
  return db
    .select({ id: projects.id, name: projects.name, color: projects.color, status: projects.status })
    .from(projects)
    .where(eq(projects.userId, ctx.userId))
    .orderBy(asc(projects.rank));
}

/** Projects with open/done counts, their next step and how long they've been quiet, for the overview. */
export async function getProjectSummaries(
  ctx: Pick<UserContext, "userId" | "today" | "settings">,
): Promise<ProjectSummary[]> {
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      color: projects.color,
      status: projects.status,
      rank: projects.rank,
      createdAt: projects.createdAt,
    })
    .from(projects)
    .where(eq(projects.userId, ctx.userId))
    .orderBy(asc(projects.rank));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const [counts, open, decided, met] = await Promise.all([
    db
      .select({
        projectId: tasks.projectId,
        open: sql<number>`count(*) filter (where ${tasks.status} = 'open')::int`,
        done: sql<number>`count(*) filter (where ${tasks.status} = 'done')::int`,
        // Finishing or editing a task touches the project.
        touched: sql<Date | null>`max(${tasks.updatedAt})`.mapWith(tasks.updatedAt),
      })
      .from(tasks)
      .where(and(eq(tasks.userId, ctx.userId), inArray(tasks.projectId, ids), isNull(tasks.parentId)))
      .groupBy(tasks.projectId),
    // Candidates for "next step": open, not parked in Someday; scheduled first (earliest day), then by rank.
    db
      .select({ id: tasks.id, projectId: tasks.projectId, title: tasks.title, scheduledDate: tasks.scheduledDate })
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, ctx.userId),
          inArray(tasks.projectId, ids),
          isNotNull(tasks.projectId),
          isNull(tasks.parentId),
          eq(tasks.status, "open"),
          ne(tasks.list, "someday"),
        ),
      )
      .orderBy(asc(tasks.scheduledDate), asc(tasks.rank)),
    db
      .select({ projectId: decisions.projectId, touched: sql<Date | null>`max(${decisions.updatedAt})`.mapWith(decisions.updatedAt) })
      .from(decisions)
      .where(and(eq(decisions.userId, ctx.userId), inArray(decisions.projectId, ids)))
      .groupBy(decisions.projectId),
    db
      .select({ projectId: meetings.projectId, day: sql<string | null>`max(${meetings.date})`.mapWith(meetings.date) })
      .from(meetings)
      .where(and(eq(meetings.userId, ctx.userId), inArray(meetings.projectId, ids)))
      .groupBy(meetings.projectId),
  ]);

  const tz = ctx.settings.timezone;
  const day = (d: Date | null | undefined) => (d ? todayIn(tz, new Date(d)) : null);
  return rows.map(({ createdAt, ...r }) => {
    const c = counts.find((x) => x.projectId === r.id);
    const next = open.find((t) => t.projectId === r.id);
    const touched = [
      day(createdAt),
      day(c?.touched),
      day(decided.find((x) => x.projectId === r.id)?.touched),
      // A meeting counts once it has happened.
      met.find((x) => x.projectId === r.id)?.day ?? null,
    ].filter((d): d is string => d !== null && d <= ctx.today);
    return {
      ...r,
      openCount: c?.open ?? 0,
      doneCount: c?.done ?? 0,
      nextTask: next ? { id: next.id, title: next.title, scheduledDate: next.scheduledDate } : null,
      quietDays: r.status === "done" ? null : quietDays(touched, ctx.today),
    };
  });
}

export async function getProject(ctx: Ctx, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const project = await db.query.projects.findFirst({
    where: and(eq(projects.id, id), eq(projects.userId, ctx.userId)),
  });
  return project ?? null;
}

/** `meetingTitle` is the title of `d.meetingId`'s meeting (when the caller joined it). */
export function toDecisionView(d: Decision, meetingTitle?: string | null): DecisionView {
  return {
    id: d.id,
    projectId: d.projectId,
    title: d.title,
    context: d.context,
    decision: d.decision,
    status: d.status,
    decidedAt: d.decidedAt,
    createdAt: new Date(d.createdAt).toISOString(),
    meeting: d.meetingId ? { id: d.meetingId, title: meetingTitle ?? "" } : null,
  };
}

/** Decisions of a project: newest decision date first, undated (still open) ones on top. */
export async function getDecisions(ctx: Ctx, projectId: string): Promise<DecisionView[]> {
  const rows = await db
    .select({ decision: decisions, meetingTitle: meetings.title })
    .from(decisions)
    .leftJoin(meetings, eq(meetings.id, decisions.meetingId))
    .where(and(eq(decisions.userId, ctx.userId), eq(decisions.projectId, projectId)))
    .orderBy(sql`${decisions.decidedAt} desc nulls first`, desc(decisions.createdAt));
  return rows.map((r) => toDecisionView(r.decision, r.meetingTitle));
}

/** The board columns of a project in order (empty until the board is first opened). */
export async function listBoardColumns(ctx: Ctx, projectId: string): Promise<BoardColumn[]> {
  const rows = await db
    .select({ id: projectColumns.id, name: projectColumns.name, position: projectColumns.position, isDone: projectColumns.isDone })
    .from(projectColumns)
    .where(and(eq(projectColumns.userId, ctx.userId), eq(projectColumns.projectId, projectId)))
    .orderBy(asc(projectColumns.position));
  return rows;
}

export type TimelineData = TimelineModel & { tasks: TimelineTask[] };

/** A project's phases, milestones, dependencies and the (top-level) tasks assigned to a phase. */
export async function getTimeline(ctx: Ctx, projectId: string): Promise<TimelineData> {
  const [phases, milestones, deps, assigned] = await Promise.all([
    db
      .select({
        id: projectPhases.id,
        name: projectPhases.name,
        startDate: projectPhases.startDate,
        endDate: projectPhases.endDate,
        color: projectPhases.color,
        position: projectPhases.position,
      })
      .from(projectPhases)
      .where(and(eq(projectPhases.userId, ctx.userId), eq(projectPhases.projectId, projectId)))
      .orderBy(asc(projectPhases.position), asc(projectPhases.startDate)),
    db
      .select({ id: projectMilestones.id, name: projectMilestones.name, date: projectMilestones.date, phaseId: projectMilestones.phaseId })
      .from(projectMilestones)
      .where(and(eq(projectMilestones.userId, ctx.userId), eq(projectMilestones.projectId, projectId)))
      .orderBy(asc(projectMilestones.date)),
    db
      .select({ phaseId: phaseDependencies.phaseId, dependsOnId: phaseDependencies.dependsOnId })
      .from(phaseDependencies)
      .innerJoin(projectPhases, eq(projectPhases.id, phaseDependencies.phaseId))
      .where(and(eq(phaseDependencies.userId, ctx.userId), eq(projectPhases.projectId, projectId))),
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        phaseId: tasks.phaseId,
        status: tasks.status,
        scheduledDate: tasks.scheduledDate,
        dueDate: tasks.dueDate,
      })
      .from(tasks)
      .where(and(eq(tasks.userId, ctx.userId), eq(tasks.projectId, projectId), isNotNull(tasks.phaseId), isNull(tasks.parentId)))
      .orderBy(asc(tasks.scheduledDate), asc(tasks.rank)),
  ]);
  return {
    phases,
    milestones,
    dependencies: deps,
    tasks: assigned.map((t) => ({ ...t, phaseId: t.phaseId! })),
  };
}
