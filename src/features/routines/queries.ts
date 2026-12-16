import "server-only";
/**
 * Read side of routines: what the runner, the Routines page and the Today card need.
 * Every query is scoped to `ctx.userId`.
 */
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { normalizeWellbeing } from "@/features/mood/lib/mood";
import { feltDays, type FeltDay } from "@/features/review/lib/felt";
import { dailyLogs, focusSessions, projects, routineRuns, routines, taskPeople, tasks, weekLogs, type Routine } from "@/db/schema";
import { addDaysISO, dayBoundsIn, type ISODate } from "@/lib/dates";
import type { UserContext } from "@/server/context";
import { getCompletedOn, getInboxTasks, getSomedayTasks, getTodayTasks, listTasks, type TaskView } from "@/server/tasks/queries";
import { runState, type RhythmState } from "./lib/rhythm";
import { isBuiltinKey, isRoutineKey, type BuiltinKey } from "./lib/steps";
import { hasAiKey } from "@/server/ai/config";

export type RunSnapshot = { id: string; currentStep: number; data: Record<string, unknown> };

export type ProjectSummary = { id: string; name: string; color: string; openCount: number; hasNextStep: boolean };

export type RunnerData = {
  key: string;
  /** Custom routines only. */
  custom: { id: string; name: string; steps: Routine["steps"] } | null;
  run: RunSnapshot | null;
  ctx: {
    today: ISODate;
    weekStartsOn: number;
    weekStart: ISODate;
    capacityMin: number;
  };
  firstName: string;
  /** The user saved an Anthropic key (AI helpers can be offered). */
  ai: boolean;
  tasks: TaskView[];
  projects: ProjectSummary[];
  log: { intention: string | null; energy: number | null; wentWell: string | null; gotInWay: string | null; mood: number | null };
  /** Mood check-in is on (Settings → Well-being): the evening reflection asks "How are you today?". */
  moodCheckIn: boolean;
  week: { wins: string | null; nextIntention: string | null };
  /** Evening wrap-up: today's focus sessions ("Focused 2× · 75 min"); zero sessions hides the line. */
  focusToday: { sessions: number; minutes: number };
  /** Weekly review: how each of the last 7 days felt (bands only, oldest first). */
  felt: FeltDay[];
  /** The task picked as "first thing tomorrow" during last night's wrap-up. */
  lastNightPick: string | null;
  /** Yesterday's "went well" line (morning plan greeting). */
  lastNightWentWell: string | null;
};

const dedupe = (lists: TaskView[][]) => {
  const seen = new Map<string, TaskView>();
  for (const list of lists) for (const t of list) if (!seen.has(t.id)) seen.set(t.id, t);
  return [...seen.values()];
};

/** Today's unfinished run of a routine (the one a reopened runner resumes). */
export async function getOpenRun(ctx: UserContext, key: string): Promise<RunSnapshot | null> {
  const [run] = await db
    .select({ id: routineRuns.id, currentStep: routineRuns.currentStep, data: routineRuns.data })
    .from(routineRuns)
    .where(
      and(
        eq(routineRuns.userId, ctx.userId),
        eq(routineRuns.routineKey, key),
        eq(routineRuns.date, ctx.today),
        isNull(routineRuns.completedAt),
      ),
    )
    .orderBy(desc(routineRuns.startedAt))
    .limit(1);
  return run ?? null;
}

export async function getCustomRoutine(ctx: Pick<UserContext, "userId">, id: string) {
  return (
    (await db.query.routines.findFirst({ where: and(eq(routines.id, id), eq(routines.userId, ctx.userId)) })) ?? null
  );
}

export function listCustomRoutines(ctx: Pick<UserContext, "userId">) {
  return db.query.routines.findMany({ where: eq(routines.userId, ctx.userId), orderBy: asc(routines.rank) });
}

/** Open tasks waiting on someone (optionally only those with a follow-up due by `dueBy`). */
function waitingTasks(ctx: UserContext, dueBy?: ISODate) {
  const ids = db
    .select({ id: taskPeople.taskId })
    .from(taskPeople)
    .where(
      and(
        eq(taskPeople.role, "waiting_on"),
        dueBy ? and(isNotNull(taskPeople.followUpDate), lte(taskPeople.followUpDate, dueBy)) : undefined,
      ),
    );
  return listTasks(ctx, inArray(tasks.id, ids), { includeSubtasks: true });
}

/** Active projects with their open task count and whether they have an actionable next step. */
export async function getProjectSummaries(ctx: UserContext): Promise<ProjectSummary[]> {
  const open = and(eq(tasks.status, "open"), isNull(tasks.parentId));
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      color: projects.color,
      openCount: sql<number>`count(${tasks.id}) filter (where ${open})::int`,
      nextCount: sql<number>`count(${tasks.id}) filter (where ${and(open, eq(tasks.list, "active"))})::int`,
    })
    .from(projects)
    .leftJoin(tasks, eq(tasks.projectId, projects.id))
    .where(and(eq(projects.userId, ctx.userId), eq(projects.status, "active")))
    .groupBy(projects.id)
    .orderBy(asc(projects.rank));
  return rows.map(({ nextCount, ...r }) => ({ ...r, hasNextStep: nextCount > 0 }));
}

async function loadPool(ctx: UserContext, key: BuiltinKey | "custom"): Promise<TaskView[]> {
  const tomorrow = addDaysISO(ctx.today, 1);
  switch (key) {
    case "morning": {
      const [{ today, leftovers }, inbox, waiting, weekTray] = await Promise.all([
        getTodayTasks(ctx),
        getInboxTasks(ctx),
        waitingTasks(ctx, ctx.today),
        listTasks(
          ctx,
          and(eq(tasks.list, "active"), isNull(tasks.scheduledDate), eq(tasks.scheduledWeek, ctx.weekStart)),
        ),
      ]);
      return dedupe([leftovers, inbox, weekTray, today, waiting]);
    }
    case "evening": {
      const [{ today }, done, next] = await Promise.all([
        getTodayTasks(ctx),
        getCompletedOn(ctx),
        listTasks(ctx, and(eq(tasks.list, "active"), eq(tasks.scheduledDate, tomorrow))),
      ]);
      return dedupe([today, done, next]);
    }
    case "weekly": {
      const nextWeek = addDaysISO(ctx.weekStart, 7);
      const [since] = dayBoundsIn(addDaysISO(ctx.today, -6), ctx.settings.timezone);
      const [inbox, wins, waiting, someday, plan] = await Promise.all([
        getInboxTasks(ctx),
        listTasks(ctx, and(eq(tasks.status, "done"), gte(tasks.completedAt, since)), {
          includeDone: true,
          orderBy: "completedAt",
        }),
        waitingTasks(ctx),
        getSomedayTasks(ctx),
        listTasks(
          ctx,
          and(
            eq(tasks.list, "active"),
            isNull(tasks.scheduledDate),
            or(eq(tasks.scheduledWeek, nextWeek), isNull(tasks.scheduledWeek)),
          ),
        ),
      ]);
      return dedupe([inbox, wins, waiting, someday, plan]);
    }
    case "reset": {
      const { today, leftovers } = await getTodayTasks(ctx);
      return dedupe([today, leftovers]);
    }
    case "inbox":
      return getInboxTasks(ctx);
    case "breathe":
    case "custom":
      return [];
  }
}

/** How many focus sessions started today, and their minutes. */
async function getFocusToday(ctx: UserContext) {
  const [start, end] = dayBoundsIn(ctx.today, ctx.settings.timezone);
  const [row] = await db
    .select({
      sessions: sql<number>`count(*)::int`,
      minutes: sql<number>`coalesce(sum(${focusSessions.minutes}), 0)::int`,
    })
    .from(focusSessions)
    .where(and(eq(focusSessions.userId, ctx.userId), gte(focusSessions.startedAt, start), lt(focusSessions.startedAt, end)));
  return { sessions: row?.sessions ?? 0, minutes: row?.minutes ?? 0 };
}

/** Everything the runner needs for one routine, or null when the key doesn't exist for this user. */
export async function getRunnerData(ctx: UserContext, key: string): Promise<RunnerData | null> {
  if (!isRoutineKey(key)) return null;
  const custom = isBuiltinKey(key) ? null : await getCustomRoutine(ctx, key);
  if (!isBuiltinKey(key) && !custom) return null;

  const nextWeek = addDaysISO(ctx.weekStart, 7);
  const reviewDays = Array.from({ length: 7 }, (_, i) => addDaysISO(ctx.today, i - 6));
  const [pool, run, projectList, log, weekRows, lastNight, weekDayLogs, focusToday, yesterdayLog] = await Promise.all([
    loadPool(ctx, isBuiltinKey(key) ? key : "custom"),
    getOpenRun(ctx, key),
    key === "weekly" ? getProjectSummaries(ctx) : Promise.resolve([]),
    db.query.dailyLogs.findFirst({ where: and(eq(dailyLogs.userId, ctx.userId), eq(dailyLogs.date, ctx.today)) }),
    key === "weekly"
      ? db.query.weekLogs.findMany({
          where: and(eq(weekLogs.userId, ctx.userId), inArray(weekLogs.weekStart, [ctx.weekStart, nextWeek])),
        })
      : Promise.resolve([]),
    key === "morning"
      ? db
          .select({ data: routineRuns.data })
          .from(routineRuns)
          .where(
            and(
              eq(routineRuns.userId, ctx.userId),
              eq(routineRuns.routineKey, "evening"),
              eq(routineRuns.date, addDaysISO(ctx.today, -1)),
            ),
          )
          .orderBy(desc(routineRuns.startedAt))
          .limit(1)
      : Promise.resolve([]),
    key === "weekly"
      ? db
          .select({ date: dailyLogs.date, mood: dailyLogs.mood, energy: dailyLogs.energy })
          .from(dailyLogs)
          .where(and(eq(dailyLogs.userId, ctx.userId), gte(dailyLogs.date, reviewDays[0]!), lte(dailyLogs.date, ctx.today)))
      : Promise.resolve([]),
    key === "evening" ? getFocusToday(ctx) : Promise.resolve({ sessions: 0, minutes: 0 }),
    key === "morning"
      ? db
          .select({ wentWell: dailyLogs.wentWell })
          .from(dailyLogs)
          .where(and(eq(dailyLogs.userId, ctx.userId), eq(dailyLogs.date, addDaysISO(ctx.today, -1))))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const pick = lastNight[0]?.data.firstTaskId;
  return {
    key,
    custom: custom ? { id: custom.id, name: custom.name, steps: custom.steps } : null,
    run,
    ctx: {
      today: ctx.today,
      weekStartsOn: ctx.weekStartsOn,
      weekStart: ctx.weekStart,
      capacityMin: ctx.settings.dailyCapacityMin,
    },
    firstName: ctx.user.name.split(" ")[0] ?? "",
    ai: await hasAiKey(ctx.userId),
    tasks: pool,
    projects: projectList,
    log: {
      intention: log?.intention ?? null,
      energy: log?.energy ?? null,
      wentWell: log?.wentWell ?? null,
      gotInWay: log?.gotInWay ?? null,
      mood: log?.mood ?? null,
    },
    moodCheckIn: normalizeWellbeing(ctx.settings.wellbeing).checkIn,
    week: {
      wins: weekRows.find((w) => w.weekStart === ctx.weekStart)?.wins ?? null,
      nextIntention: weekRows.find((w) => w.weekStart === nextWeek)?.intention ?? null,
    },
    lastNightPick: typeof pick === "string" ? pick : null,
    focusToday,
    lastNightWentWell: yesterdayLog[0]?.wentWell?.trim() || null,
    // With the check-in switched off, only the evening energy speaks for a day.
    felt:
      key === "weekly"
        ? feltDays(reviewDays, normalizeWellbeing(ctx.settings.wellbeing).checkIn ? weekDayLogs : weekDayLogs.map((l) => ({ ...l, mood: null })))
        : [],
  };
}

// ── Routines page ───────────────────────────────────────────────────────────

export type RoutineOverview = {
  key: string;
  lastRun: ISODate | null;
  rhythm: { date: ISODate; state: RhythmState }[];
};

/** Rhythm marks (per routine key) and last run dates for the last `days` days. */
export async function getRoutineHistory(ctx: UserContext, days = 14) {
  const from = addDaysISO(ctx.today, -(days - 1));
  const [runs, logs, weeks, lastRuns] = await Promise.all([
    db
      .select({
        routineKey: routineRuns.routineKey,
        date: routineRuns.date,
        currentStep: routineRuns.currentStep,
        completedAt: routineRuns.completedAt,
        data: routineRuns.data,
      })
      .from(routineRuns)
      .where(and(eq(routineRuns.userId, ctx.userId), gte(routineRuns.date, from))),
    db
      .select({ date: dailyLogs.date, morningDoneAt: dailyLogs.morningDoneAt, eveningDoneAt: dailyLogs.eveningDoneAt })
      .from(dailyLogs)
      .where(and(eq(dailyLogs.userId, ctx.userId), gte(dailyLogs.date, from))),
    db
      .select({ reviewedAt: weekLogs.reviewedAt })
      .from(weekLogs)
      .where(and(eq(weekLogs.userId, ctx.userId), isNotNull(weekLogs.reviewedAt)))
      .orderBy(desc(weekLogs.reviewedAt))
      .limit(1),
    db
      .select({ routineKey: routineRuns.routineKey, last: sql<string>`max(${routineRuns.date})` })
      .from(routineRuns)
      .where(and(eq(routineRuns.userId, ctx.userId), isNotNull(routineRuns.completedAt)))
      .groupBy(routineRuns.routineKey),
  ]);

  const marks = new Map<string, { date: ISODate; state: RhythmState }[]>();
  const add = (key: string, date: ISODate, state: RhythmState) => {
    if (state === "none") return;
    marks.set(key, [...(marks.get(key) ?? []), { date, state }]);
  };
  for (const run of runs) add(run.routineKey, run.date, runState(run));
  for (const log of logs) {
    if (log.morningDoneAt) add("morning", log.date, "done");
    if (log.eveningDoneAt) add("evening", log.date, "done");
  }

  const last = new Map(lastRuns.map((r) => [r.routineKey, r.last]));
  return { marks, last, lastReviewedAt: weeks[0]?.reviewedAt ?? null };
}

// ── Today card ──────────────────────────────────────────────────────────────

export async function getCardState(ctx: UserContext) {
  const [log, week, runs, custom] = await Promise.all([
    db.query.dailyLogs.findFirst({ where: and(eq(dailyLogs.userId, ctx.userId), eq(dailyLogs.date, ctx.today)) }),
    db.query.weekLogs.findFirst({
      where: and(eq(weekLogs.userId, ctx.userId), eq(weekLogs.weekStart, ctx.weekStart)),
    }),
    db
      .select({ routineKey: routineRuns.routineKey, completedAt: routineRuns.completedAt, data: routineRuns.data })
      .from(routineRuns)
      .where(and(eq(routineRuns.userId, ctx.userId), eq(routineRuns.date, ctx.today))),
    db.query.routines.findMany({
      where: and(eq(routines.userId, ctx.userId), eq(routines.active, true)),
      orderBy: asc(routines.rank),
    }),
  ]);
  return {
    morningDone: Boolean(log?.morningDoneAt),
    eveningDone: Boolean(log?.eveningDoneAt),
    weekReviewed: Boolean(week?.reviewedAt),
    runsToday: runs.map((r) => ({
      routineKey: r.routineKey,
      completed: Boolean(r.completedAt),
      dismissed: Boolean(r.data.dismissed),
    })),
    // A checklist without steps has nothing to run yet: no card for it.
    custom: custom
      .filter((r) => r.steps.length > 0)
      .map((r) => ({ id: r.id, name: r.name, weekdays: r.weekdays, time: r.time, active: r.active, steps: r.steps.length })),
  };
}
