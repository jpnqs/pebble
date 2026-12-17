import "server-only";
/**
 * Meeting reads, always scoped by user. Server-only (they take a context with userId),
 * so never import them from a "use server" module's exports.
 */
import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { meetingPeople, meetings, people, projects, taskMeetings, taskPeople, tasks } from "@/db/schema";
import type { ISODate } from "@/lib/dates";
import type { UserContext } from "@/server/context";
import { listTasks } from "@/server/tasks/queries";
import { mergeTaskMeetings, type TaskMeeting } from "./lib/task-meetings";

type Ctx = Pick<UserContext, "userId">;

export type MeetingAttendee = { id: string; name: string };
export type MeetingProject = { id: string; name: string; color: string };

/** A meeting row as lists show it. */
export type MeetingSummary = {
  id: string;
  title: string;
  date: ISODate;
  project: MeetingProject | null;
  attendees: MeetingAttendee[];
  openCount: number;
  doneCount: number;
};

export type MeetingDetail = MeetingSummary & { notes: string; summary: string | null; summaryNotesHash: string | null };

export type PersonOption = { id: string; name: string; team: string | null };
export type ProjectOption = { id: string; name: string; color: string };

async function summaries(ctx: Ctx, where: SQL | undefined, opts: { limit?: number; order?: "asc" | "desc" } = {}) {
  const query = db
    .select({
      id: meetings.id,
      title: meetings.title,
      date: meetings.date,
      notes: meetings.notes,
      summary: meetings.summary,
      summaryNotesHash: meetings.summaryNotesHash,
      project: { id: projects.id, name: projects.name, color: projects.color },
    })
    .from(meetings)
    .leftJoin(projects, eq(projects.id, meetings.projectId))
    .where(and(eq(meetings.userId, ctx.userId), where))
    .orderBy(opts.order === "asc" ? asc(meetings.date) : desc(meetings.date), desc(meetings.createdAt));
  const rows = opts.limit ? await query.limit(opts.limit) : await query;
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const [attendees, counts] = await Promise.all([
    db
      .select({ meetingId: meetingPeople.meetingId, id: people.id, name: people.name })
      .from(meetingPeople)
      .innerJoin(people, eq(people.id, meetingPeople.personId))
      .where(inArray(meetingPeople.meetingId, ids))
      .orderBy(asc(people.name)),
    db
      .select({
        meetingId: tasks.meetingId,
        open: sql<number>`count(*) filter (where ${tasks.status} = 'open')::int`,
        done: sql<number>`count(*) filter (where ${tasks.status} = 'done')::int`,
      })
      .from(tasks)
      .where(and(eq(tasks.userId, ctx.userId), inArray(tasks.meetingId, ids)))
      .groupBy(tasks.meetingId),
  ]);

  return rows.map((r) => {
    const count = counts.find((c) => c.meetingId === r.id);
    return {
      id: r.id,
      title: r.title,
      date: r.date,
      notes: r.notes,
      summary: r.summary,
      summaryNotesHash: r.summaryNotesHash,
      project: r.project?.id ? r.project : null,
      attendees: attendees.filter((a) => a.meetingId === r.id).map((a) => ({ id: a.id, name: a.name })),
      openCount: count?.open ?? 0,
      doneCount: count?.done ?? 0,
    };
  });
}

const withoutNotes = ({
  notes: _notes,
  summary: _summary,
  summaryNotesHash: _hash,
  ...rest
}: MeetingDetail): MeetingSummary => rest;

/** All meetings of the user, newest first (the list groups them). */
export async function listMeetings(ctx: Ctx): Promise<MeetingSummary[]> {
  return (await summaries(ctx, undefined)).map(withoutNotes);
}

export async function getMeeting(ctx: Ctx, id: string): Promise<MeetingDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [meeting] = await summaries(ctx, eq(meetings.id, id));
  return meeting ?? null;
}

/** Up to `limit` upcoming (incl. today, soonest first) and recent past meetings matching `where`. */
async function aroundToday(ctx: Ctx & { today: ISODate }, where: SQL, limit = 5) {
  const [upcoming, recent] = await Promise.all([
    summaries(ctx, and(where, gte(meetings.date, ctx.today)), { limit, order: "asc" }),
    summaries(ctx, and(where, lt(meetings.date, ctx.today)), { limit }),
  ]);
  return { upcoming: upcoming.map(withoutNotes), recent: recent.map(withoutNotes) };
}

export function getProjectMeetings(ctx: Ctx & { today: ISODate }, projectId: string) {
  return aroundToday(ctx, eq(meetings.projectId, projectId));
}

export function getPersonMeetings(ctx: Ctx & { today: ISODate }, personId: string) {
  const attended = db
    .select({ id: meetingPeople.meetingId })
    .from(meetingPeople)
    .where(eq(meetingPeople.personId, personId));
  return aroundToday(ctx, inArray(meetings.id, attended));
}

/** Most recent meetings (by date, then edit time) for the palette. */
export async function getRecentMeetings(ctx: Ctx, limit = 12) {
  return db
    .select({ id: meetings.id, title: meetings.title, date: meetings.date })
    .from(meetings)
    .where(eq(meetings.userId, ctx.userId))
    .orderBy(desc(meetings.date), desc(meetings.updatedAt))
    .limit(limit);
}

export async function getPeopleOptions(ctx: Ctx): Promise<PersonOption[]> {
  return db
    .select({ id: people.id, name: people.name, team: people.team })
    .from(people)
    .where(eq(people.userId, ctx.userId))
    .orderBy(asc(people.name));
}

export async function getProjectOptions(ctx: Ctx): Promise<ProjectOption[]> {
  return db
    .select({ id: projects.id, name: projects.name, color: projects.color })
    .from(projects)
    .where(and(eq(projects.userId, ctx.userId), inArray(projects.status, ["active", "paused"])))
    .orderBy(asc(projects.rank));
}

/**
 * Open tasks (incl. subtasks) linked to any of these people, for the meeting's 1:1 panel
 * (`groupOneOnOnes` splits them into waiting-ons and agendas, like the person page).
 */
export function getAttendeeTasks(ctx: Ctx, personIds: string[]) {
  if (personIds.length === 0) return Promise.resolve([]);
  const linked = db.select({ id: taskPeople.taskId }).from(taskPeople).where(inArray(taskPeople.personId, personIds));
  return listTasks(ctx, inArray(tasks.id, linked), { includeSubtasks: true });
}

/** Meetings of one task: the one it came from plus the ones it is attached to, newest first. */
export async function getTaskMeetings(ctx: Ctx, taskId: string): Promise<TaskMeeting[]> {
  const [task] = await db
    .select({ meetingId: tasks.meetingId })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, ctx.userId)));
  if (!task) return [];
  const attached = db.select({ id: taskMeetings.meetingId }).from(taskMeetings).where(eq(taskMeetings.taskId, taskId));
  const rows = await db
    .select({ id: meetings.id, title: meetings.title, date: meetings.date })
    .from(meetings)
    .where(
      and(
        eq(meetings.userId, ctx.userId),
        task.meetingId ? or(eq(meetings.id, task.meetingId), inArray(meetings.id, attached)) : inArray(meetings.id, attached),
      ),
    );
  return mergeTaskMeetings(task.meetingId, rows);
}

/** Tasks attached to a meeting (not the ones made from its notes, which the action items show). */
export function getAttachedTasks(ctx: Ctx, meetingId: string) {
  const attached = db.select({ id: taskMeetings.taskId }).from(taskMeetings).where(eq(taskMeetings.meetingId, meetingId));
  return listTasks(ctx, and(inArray(tasks.id, attached), or(isNull(tasks.meetingId), ne(tasks.meetingId, meetingId))), {
    includeDone: true,
    includeSubtasks: true,
  });
}
