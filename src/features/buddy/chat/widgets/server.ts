import "server-only";
/**
 * Loads the data behind a chat widget for the signed-in user (every query filters by `ctx.userId`)
 * and shapes it with the pure builders. Not a "use server" file: only `openWidget` in
 * `../actions.ts` and the chat turn call it. Timestamps are grouped by the user's local day.
 */
import { and, asc, eq, gte, isNotNull, isNull, lt, ne, sql, type SQLWrapper } from "drizzle-orm";
import { db } from "@/db";
import { dailyLogs, focusSessions, people, projects, taskPeople, tasks } from "@/db/schema";
import { addDaysISO, dayBoundsIn, type ISODate } from "@/lib/dates";
import type { UserContext } from "@/server/context";
import { listTasks } from "@/server/tasks/queries";
import { clipText, tasksInput } from "../lib";
import { taskConditions } from "../server";
import {
  buildDone,
  buildFocus,
  buildMood,
  buildProjectList,
  buildProjectOne,
  buildSlipping,
  buildTasks,
  buildWaiting,
  buildWeekLoad,
  projectBreakdown,
  TASK_ROWS,
} from "./build";
import type { Widget, WidgetData, WidgetSpec } from "./types";

type Ctx = UserContext;

/** `YYYY-MM-DD` of a timestamp column in the user's timezone. */
const localDay = (column: SQLWrapper, tz: string) =>
  sql<string>`to_char((${column} at time zone ${tz})::date, 'YYYY-MM-DD')`;

async function dataFor(ctx: Ctx, spec: WidgetSpec): Promise<WidgetData> {
  const tz = ctx.settings.timezone;
  const { userId, today } = ctx;
  const topLevel = and(eq(tasks.userId, userId), isNull(tasks.parentId));

  switch (spec.kind) {
    case "tasks": {
      const done = spec.view === "done_today" || spec.view === "done_week";
      const input = tasksInput.parse({ view: spec.view, project: spec.project, person: spec.person });
      const rows = await listTasks(ctx, and(...taskConditions(ctx, input)), {
        includeDone: done,
        ...(done && { orderBy: "completedAt" as const }),
      });
      return buildTasks(
        rows.slice(0, TASK_ROWS).map((t) => ({
          id: t.id,
          title: clipText(t.title, 120),
          status: t.status,
          list: t.list,
          scheduledDate: t.scheduledDate,
          scheduledTime: t.scheduledTime,
          dueDate: t.dueDate,
          focused: t.focusDate === today && t.status === "open",
          priority: t.priority,
          estimateMin: t.estimateMin,
          project: t.project?.name ?? null,
        })),
        rows.length,
      );
    }

    case "week_load": {
      const start = spec.week === "this" ? ctx.weekStart : addDaysISO(ctx.weekStart, 7);
      const end = addDaysISO(start, 6);
      const open = and(topLevel, eq(tasks.status, "open"), eq(tasks.list, "active"));
      const [planned, [counts]] = await Promise.all([
        db
          .select({ scheduledDate: tasks.scheduledDate, estimateMin: tasks.estimateMin })
          .from(tasks)
          .where(and(open, gte(tasks.scheduledDate, start), sql`${tasks.scheduledDate} <= ${end}`)),
        db
          .select({
            overdue: sql<number>`count(*) filter (where ${lt(tasks.scheduledDate, today)})::int`,
            unscheduled: sql<number>`count(*) filter (where ${and(isNull(tasks.scheduledDate), eq(tasks.scheduledWeek, start))})::int`,
          })
          .from(tasks)
          .where(open),
      ]);
      return buildWeekLoad(start, planned, { overdue: counts?.overdue ?? 0, unscheduled: counts?.unscheduled ?? 0 });
    }

    case "done": {
      const [from] = dayBoundsIn(addDaysISO(today, -(spec.days * 2 - 1)), tz);
      const day = localDay(tasks.completedAt, tz);
      const rows = await db
        .select({ date: day, count: sql<number>`count(*)::int` })
        .from(tasks)
        .where(and(topLevel, eq(tasks.status, "done"), gte(tasks.completedAt, from)))
        .groupBy(day);
      return buildDone(today, spec.days, rows);
    }

    case "focus": {
      const [from] = dayBoundsIn(addDaysISO(today, -(spec.days * 2 - 1)), tz);
      const day = localDay(focusSessions.startedAt, tz);
      const rows = await db
        .select({ date: day, minutes: sql<number>`coalesce(sum(${focusSessions.minutes}), 0)::int`, sessions: sql<number>`count(*)::int` })
        .from(focusSessions)
        .where(and(eq(focusSessions.userId, userId), gte(focusSessions.startedAt, from)))
        .groupBy(day);
      return buildFocus(today, spec.days, rows);
    }

    case "projects": {
      if (spec.project) {
        const pattern = `%${spec.project.replace(/[\\%_]/g, "\\$&")}%`;
        const [project] = await db
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(and(eq(projects.userId, userId), sql`${projects.name} ilike ${pattern}`))
          .orderBy(sql`${projects.status} = 'done'`, asc(projects.rank))
          .limit(1);
        if (!project) return buildProjectOne(null);
        const rows = await db
          .select({ status: tasks.status, scheduledDate: tasks.scheduledDate, scheduledWeek: tasks.scheduledWeek })
          .from(tasks)
          .where(and(topLevel, eq(tasks.projectId, project.id), ne(tasks.status, "cancelled")));
        return buildProjectOne(projectBreakdown(project, rows, { today, weekStart: ctx.weekStart }));
      }
      const rows = await db
        .select({
          id: projects.id,
          name: projects.name,
          open: sql<number>`count(${tasks.id}) filter (where ${tasks.status} = 'open')::int`,
          done: sql<number>`count(${tasks.id}) filter (where ${tasks.status} = 'done')::int`,
        })
        .from(projects)
        .leftJoin(tasks, and(eq(tasks.projectId, projects.id), isNull(tasks.parentId)))
        .where(and(eq(projects.userId, userId), eq(projects.status, "active")))
        .groupBy(projects.id, projects.name);
      return buildProjectList(rows);
    }

    case "waiting": {
      const since = localDay(taskPeople.createdAt, tz);
      const rows = await db
        .select({ taskId: tasks.id, title: tasks.title, person: people.name, since })
        .from(taskPeople)
        .innerJoin(tasks, eq(tasks.id, taskPeople.taskId))
        .innerJoin(people, eq(people.id, taskPeople.personId))
        .where(and(eq(tasks.userId, userId), eq(people.userId, userId), eq(tasks.status, "open"), eq(taskPeople.role, "waiting_on")))
        .orderBy(asc(taskPeople.createdAt))
        .limit(10);
      return buildWaiting(rows.map((r) => ({ ...r, title: clipText(r.title, 120), since: r.since as ISODate })));
    }

    case "slipping": {
      const rows = await db
        .select({ taskId: tasks.id, title: tasks.title, carryCount: tasks.carryCount })
        .from(tasks)
        .where(and(topLevel, eq(tasks.status, "open"), gte(tasks.carryCount, 2)))
        .orderBy(sql`${tasks.carryCount} desc`)
        .limit(8);
      return buildSlipping(rows.map((r) => ({ ...r, title: clipText(r.title, 120) })));
    }

    case "mood": {
      const rows = await db
        .select({ date: dailyLogs.date, mood: dailyLogs.mood, tags: dailyLogs.moodTags })
        .from(dailyLogs)
        .where(
          and(
            eq(dailyLogs.userId, userId),
            isNotNull(dailyLogs.mood),
            gte(dailyLogs.date, addDaysISO(today, -(spec.days - 1))),
            sql`${dailyLogs.date} <= ${today}`,
          ),
        );
      return buildMood(today, spec.days, rows);
    }
  }
}

/** A frozen snapshot of what `spec` shows right now. */
export async function loadWidget(ctx: Ctx, spec: WidgetSpec): Promise<Widget> {
  const data = await dataFor(ctx, spec);
  return { spec, asOf: new Date().toISOString(), today: ctx.today, data } as Widget;
}
