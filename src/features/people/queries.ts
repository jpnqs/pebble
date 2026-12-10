import "server-only";
/**
 * People reads for server components. Not server actions (they take a context with the userId),
 * so never re-export these from a "use server" module.
 */
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { meetingPeople, people, taskPeople, tasks, type Person } from "@/db/schema";
import { todayIn, type ISODate } from "@/lib/dates";
import type { UserContext } from "@/server/context";
import { listTasks, type TaskView } from "@/server/tasks/queries";
import type { PersonMeta } from "./lib/waiting";

type Ctx = Pick<UserContext, "userId">;

export type PersonWithCounts = Pick<Person, "id" | "name" | "team" | "isTeam"> & {
  related: number;
  waiting: number;
  meetings: number;
  /** Earliest follow-up date of an open waiting-on, if any. */
  nextFollowUp: ISODate | null;
};

/** All people and teams with counts of open related tasks, open waiting-ons and meetings. */
export async function listPeopleWithCounts(ctx: Ctx): Promise<PersonWithCounts[]> {
  const openLinks = (role: "related" | "waiting_on") => sql<number>`(
    select count(*)::int from ${taskPeople}
    inner join ${tasks} on ${tasks.id} = ${taskPeople.taskId}
    where ${taskPeople.personId} = ${people.id} and ${taskPeople.role} = ${role} and ${tasks.status} = 'open'
  )`;
  return db
    .select({
      id: people.id,
      name: people.name,
      team: people.team,
      isTeam: people.isTeam,
      related: openLinks("related"),
      waiting: openLinks("waiting_on"),
      meetings: sql<number>`(select count(*)::int from ${meetingPeople} where ${meetingPeople.personId} = ${people.id})`,
      nextFollowUp: sql<string | null>`(
        select min(${taskPeople.followUpDate})::text from ${taskPeople}
        inner join ${tasks} on ${tasks.id} = ${taskPeople.taskId}
        where ${taskPeople.personId} = ${people.id} and ${taskPeople.role} = 'waiting_on' and ${tasks.status} = 'open'
      )`,
    })
    .from(people)
    .where(eq(people.userId, ctx.userId))
    .orderBy(asc(sql`lower(${people.name})`));
}

export async function getPerson(ctx: Ctx, id: string) {
  const person = await db.query.people.findFirst({ where: and(eq(people.id, id), eq(people.userId, ctx.userId)) });
  return person ?? null;
}

/** Ids of tasks linked to people with this role (optionally one person). */
function linkedTaskIds(role: "related" | "waiting_on", personId?: string) {
  const where: SQL[] = [eq(taskPeople.role, role)];
  if (personId) where.push(eq(taskPeople.personId, personId));
  return db
    .select({ id: taskPeople.taskId })
    .from(taskPeople)
    .where(and(...where));
}

/** Open tasks (incl. subtasks) waiting on someone, optionally narrowed (e.g. one project or person). */
export function listWaitingTasks(ctx: Ctx, opts: { personId?: string; where?: SQL } = {}) {
  return listTasks(ctx, and(inArray(tasks.id, linkedTaskIds("waiting_on", opts.personId)), opts.where), {
    includeSubtasks: true,
  });
}

/** The 1:1 agenda: open tasks related to this person. */
export function listAgendaTasks(ctx: Ctx, personId: string) {
  return listTasks(ctx, inArray(tasks.id, linkedTaskIds("related", personId)), { includeSubtasks: true });
}

/** Name/team of the people linked to these tasks, for group headers. */
export async function peopleMetaFor(ctx: Ctx, list: TaskView[]): Promise<Record<string, PersonMeta>> {
  const ids = [...new Set(list.flatMap((t) => t.people.map((p) => p.id)))];
  if (ids.length === 0) return {};
  const rows = await db
    .select({ id: people.id, name: people.name, team: people.team, isTeam: people.isTeam })
    .from(people)
    .where(and(eq(people.userId, ctx.userId), inArray(people.id, ids)));
  return Object.fromEntries(rows.map((r) => [r.id, r]));
}

/**
 * The day each task started waiting. `task_people` has no timestamp of its own yet, so this is
 * the day the task was created, in the user's timezone.
 */
export function waitingSince(list: TaskView[], timezone: string): Record<string, ISODate> {
  return Object.fromEntries(list.map((t) => [t.id, todayIn(timezone, new Date(t.createdAt))]));
}
