import "server-only";
/**
 * Project reads for server components. NOT server actions (they take a context with a userId),
 * so never re-export them from a "use server" module.
 */
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { decisions, meetings, projects, tasks, type Decision } from "@/db/schema";
import type { UserContext } from "@/server/context";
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

/** Projects with open/done counts and their next step, for the overview. */
export async function getProjectSummaries(ctx: Ctx): Promise<ProjectSummary[]> {
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      color: projects.color,
      status: projects.status,
      rank: projects.rank,
    })
    .from(projects)
    .where(eq(projects.userId, ctx.userId))
    .orderBy(asc(projects.rank));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const [counts, open] = await Promise.all([
    db
      .select({
        projectId: tasks.projectId,
        open: sql<number>`count(*) filter (where ${tasks.status} = 'open')::int`,
        done: sql<number>`count(*) filter (where ${tasks.status} = 'done')::int`,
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
  ]);

  return rows.map((r) => {
    const c = counts.find((x) => x.projectId === r.id);
    const next = open.find((t) => t.projectId === r.id);
    return {
      ...r,
      openCount: c?.open ?? 0,
      doneCount: c?.done ?? 0,
      nextTask: next ? { id: next.id, title: next.title, scheduledDate: next.scheduledDate } : null,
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
