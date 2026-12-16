"use server";

/**
 * Routine mutations: runs (progress, completion, "not today"), the daily/weekly journal fields a
 * routine writes, and custom checklist routines. Every action is scoped to the signed-in user via
 * `getUserContext()`. Tasks are only ever changed through `server/tasks/actions.ts`.
 */
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { taskErrorCode } from "@/lib/tasks/errors";
import { db } from "@/db";
import { dailyLogs, routineRuns, routines, weekLogs, type Routine } from "@/db/schema";
import { addDaysISO, weekStartOf } from "@/lib/dates";
import { getUserContext } from "@/server/context";
import { routineDay } from "./lib/day";
import { isRoutineKey } from "./lib/steps";

export type RoutineActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

const routineKey = z.string().refine(isRoutineKey, "Unknown routine");
const runData = z.record(z.string(), z.unknown()).refine((d) => JSON.stringify(d).length < 50_000, "Too much data");
const hhmm = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)
  .transform((v) => v.slice(0, 5));
const optionalText = z
  .string()
  .max(2000)
  .transform((v) => v.trim() || null)
  .nullable();

function ok<T>(data: T, revalidate = true): RoutineActionResult<T> {
  if (revalidate) revalidatePath("/", "layout");
  return { ok: true, data };
}

/** Never sends raw error text to the client: a stable code (lib/tasks/errors.ts) instead. */
function fail(error: unknown): RoutineActionResult<never> {
  if (!(error instanceof z.ZodError)) console.error(error);
  return { ok: false, error: taskErrorCode(error) };
}

async function ownedRun(userId: string, id: string) {
  const run = await db.query.routineRuns.findFirst({
    where: and(eq(routineRuns.id, z.uuid().parse(id)), eq(routineRuns.userId, userId)),
  });
  if (!run) throw new Error("not_found");
  return run;
}

async function upsertDailyLog(userId: string, date: string, patch: Partial<typeof dailyLogs.$inferInsert>) {
  await db
    .insert(dailyLogs)
    .values({ userId, date, ...patch })
    .onConflictDoUpdate({ target: [dailyLogs.userId, dailyLogs.date], set: patch });
}

async function upsertWeekLog(userId: string, weekStart: string, patch: Partial<typeof weekLogs.$inferInsert>) {
  await db
    .insert(weekLogs)
    .values({ userId, weekStart, ...patch })
    .onConflictDoUpdate({ target: [weekLogs.userId, weekLogs.weekStart], set: patch });
}

// ── Runs ─────────────────────────────────────────────────────────────────────

/** Resume today's unfinished run of `key`, or start a new one. Clears an earlier "Not today". */
export async function beginRun(key: string): Promise<RoutineActionResult<{ id: string }>> {
  try {
    const ctx = await getUserContext();
    const k = routineKey.parse(key);
    const [open] = await db
      .select()
      .from(routineRuns)
      .where(
        and(
          eq(routineRuns.userId, ctx.userId),
          eq(routineRuns.routineKey, k),
          eq(routineRuns.date, ctx.today),
          isNull(routineRuns.completedAt),
        ),
      )
      .orderBy(desc(routineRuns.startedAt))
      .limit(1);
    if (open) {
      if (open.data.dismissed) {
        const { dismissed: _, ...rest } = open.data;
        await db.update(routineRuns).set({ data: rest }).where(eq(routineRuns.id, open.id));
      }
      return ok({ id: open.id }, false);
    }
    const [run] = await db
      .insert(routineRuns)
      .values({ userId: ctx.userId, routineKey: k, date: ctx.today })
      .returning({ id: routineRuns.id });
    return ok({ id: run!.id }, false);
  } catch (e) {
    return fail(e);
  }
}

const progressSchema = z.object({ currentStep: z.number().int().min(0).max(200), data: runData });

/** Save where the user is (step index + step data), e.g. on every step change and on pause. */
export async function saveRunProgress(
  runId: string,
  progress: z.input<typeof progressSchema>,
): Promise<RoutineActionResult> {
  try {
    const ctx = await getUserContext();
    const run = await ownedRun(ctx.userId, runId);
    if (run.completedAt) return ok(null, false);
    const data = progressSchema.parse(progress);
    await db
      .update(routineRuns)
      .set({ currentStep: data.currentStep, data: data.data })
      .where(eq(routineRuns.id, run.id));
    return ok(null, false);
  } catch (e) {
    return fail(e);
  }
}

/** Finish a run and record its outcome (morning/evening done, week reviewed). */
export async function completeRun(runId: string, data?: Record<string, unknown>): Promise<RoutineActionResult> {
  try {
    const ctx = await getUserContext();
    const run = await ownedRun(ctx.userId, runId);
    if (run.completedAt) return ok(null);
    const now = new Date();
    await db
      .update(routineRuns)
      .set({ completedAt: now, ...(data ? { data: runData.parse(data) } : {}) })
      .where(eq(routineRuns.id, run.id));
    if (run.routineKey === "morning") await upsertDailyLog(ctx.userId, run.date, { morningDoneAt: now });
    if (run.routineKey === "evening") await upsertDailyLog(ctx.userId, run.date, { eveningDoneAt: now });
    // The week the review was opened in, even when it ends after midnight in a new week.
    if (run.routineKey === "weekly") await upsertWeekLog(ctx.userId, weekStartOf(run.date, ctx.weekStartsOn), { reviewedAt: now });
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

/** "Not today": hide the Today card for this routine until tomorrow. */
export async function dismissRoutine(key: string): Promise<RoutineActionResult> {
  try {
    const ctx = await getUserContext();
    const k = routineKey.parse(key);
    const [open] = await db
      .select()
      .from(routineRuns)
      .where(
        and(
          eq(routineRuns.userId, ctx.userId),
          eq(routineRuns.routineKey, k),
          eq(routineRuns.date, ctx.today),
          isNull(routineRuns.completedAt),
        ),
      )
      .limit(1);
    if (open) {
      await db
        .update(routineRuns)
        .set({ data: { ...open.data, dismissed: true } })
        .where(eq(routineRuns.id, open.id));
    } else {
      await db.insert(routineRuns).values({ userId: ctx.userId, routineKey: k, date: ctx.today, data: { dismissed: true } });
    }
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

/** Undo "Not today". */
export async function undismissRoutine(key: string): Promise<RoutineActionResult> {
  try {
    const ctx = await getUserContext();
    const k = routineKey.parse(key);
    const runs = await db
      .select()
      .from(routineRuns)
      .where(and(eq(routineRuns.userId, ctx.userId), eq(routineRuns.routineKey, k), eq(routineRuns.date, ctx.today)));
    for (const run of runs.filter((r) => r.data.dismissed)) {
      const { dismissed: _, ...rest } = run.data;
      if (run.currentStep === 0 && Object.keys(rest).length === 0) {
        await db.delete(routineRuns).where(eq(routineRuns.id, run.id));
      } else {
        await db.update(routineRuns).set({ data: rest }).where(eq(routineRuns.id, run.id));
      }
    }
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

// ── Journal ──────────────────────────────────────────────────────────────────

const dailySchema = z
  .object({
    intention: optionalText,
    energy: z.number().int().min(1).max(5).nullable(),
    wentWell: optionalText,
    gotInWay: optionalText,
  })
  .partial()
  .strict();

/**
 * Today's intention / energy / reflections (each optional). `day`: the day the routine was opened
 * on, so a wrap-up that runs past midnight still writes to its own day (see lib/day.ts).
 */
export async function saveDailyLog(patch: z.input<typeof dailySchema>, day?: string): Promise<RoutineActionResult> {
  try {
    const ctx = await getUserContext();
    const data = dailySchema.parse(patch);
    if (Object.keys(data).length === 0) return ok(null, false);
    await upsertDailyLog(ctx.userId, routineDay(day, ctx.today), data);
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

const weekSchema = z.object({
  /** "current" = the week being reviewed (wins); "next" = the week being planned (intention). */
  week: z.enum(["current", "next"]),
  intention: optionalText.optional(),
  wins: optionalText.optional(),
});

/** `day`: the day the review was opened on; "current" is that day's week (see lib/day.ts). */
export async function saveWeekLog(input: z.input<typeof weekSchema>, day?: string): Promise<RoutineActionResult> {
  try {
    const ctx = await getUserContext();
    const { week, ...patch } = weekSchema.parse(input);
    const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    if (Object.keys(set).length === 0) return ok(null, false);
    const weekStart = weekStartOf(routineDay(day, ctx.today), ctx.weekStartsOn);
    await upsertWeekLog(ctx.userId, week === "current" ? weekStart : addDaysISO(weekStart, 7), set);
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

// ── Custom routines ──────────────────────────────────────────────────────────

const stepSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().trim().min(1).max(200),
  note: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((v) => v || undefined),
});

const routineSchema = z.object({
  name: z.string().trim().min(1).max(120),
  steps: z.array(stepSchema).max(50),
  weekdays: z
    .array(z.number().int().min(0).max(6))
    .max(7)
    .transform((d) => [...new Set(d)].sort()),
  time: hhmm.nullable(),
  active: z.boolean(),
});
export type RoutineInput = z.input<typeof routineSchema>;

async function ownedRoutine(userId: string, id: string) {
  const routine = await db.query.routines.findFirst({
    where: and(eq(routines.id, z.uuid().parse(id)), eq(routines.userId, userId)),
  });
  if (!routine) throw new Error("not_found");
  return routine;
}

export async function createRoutine(input: RoutineInput): Promise<RoutineActionResult<Routine>> {
  try {
    const ctx = await getUserContext();
    const data = routineSchema.parse(input);
    const [last] = await db
      .select({ rank: routines.rank })
      .from(routines)
      .where(eq(routines.userId, ctx.userId))
      .orderBy(desc(routines.rank))
      .limit(1);
    const [routine] = await db
      .insert(routines)
      .values({ ...data, userId: ctx.userId, rank: generateKeyBetween(last?.rank ?? null, null) })
      .returning();
    return ok(routine!);
  } catch (e) {
    return fail(e);
  }
}

export async function updateRoutine(id: string, input: Partial<RoutineInput>): Promise<RoutineActionResult<Routine>> {
  try {
    const ctx = await getUserContext();
    await ownedRoutine(ctx.userId, id);
    const data = routineSchema.partial().parse(input);
    const [routine] = await db.update(routines).set(data).where(eq(routines.id, id)).returning();
    return ok(routine!);
  } catch (e) {
    return fail(e);
  }
}

/** Delete; returns the row so the client can offer undo via `restoreRoutine`. */
export async function deleteRoutine(id: string): Promise<RoutineActionResult<Routine>> {
  try {
    const ctx = await getUserContext();
    const routine = await ownedRoutine(ctx.userId, id);
    await db.delete(routines).where(eq(routines.id, routine.id));
    return ok(routine);
  } catch (e) {
    return fail(e);
  }
}

export async function restoreRoutine(routine: Routine): Promise<RoutineActionResult> {
  try {
    const ctx = await getUserContext();
    const data = routineSchema.parse(routine);
    await db
      .insert(routines)
      .values({ ...data, id: z.uuid().parse(routine.id), userId: ctx.userId, rank: z.string().min(1).max(200).parse(routine.rank) })
      .onConflictDoNothing();
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

/** Move a routine one place up or down in the list. */
export async function moveRoutine(id: string, dir: "up" | "down"): Promise<RoutineActionResult> {
  try {
    const ctx = await getUserContext();
    const list = await db
      .select({ id: routines.id, rank: routines.rank })
      .from(routines)
      .where(eq(routines.userId, ctx.userId))
      .orderBy(asc(routines.rank));
    const i = list.findIndex((r) => r.id === id);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return ok(null, false);
    // Place it on the far side of its neighbour.
    const lo = dir === "up" ? (list[j - 1]?.rank ?? null) : list[j]!.rank;
    const hi = dir === "up" ? list[j]!.rank : (list[j + 1]?.rank ?? null);
    await db.update(routines).set({ rank: generateKeyBetween(lo, hi) }).where(eq(routines.id, id));
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

/** Light list for the command palette (only checklists with something to run). */
export async function listRoutinesForPalette(): Promise<{ id: string; name: string }[]> {
  const ctx = await getUserContext();
  const rows = await db
    .select({ id: routines.id, name: routines.name, steps: routines.steps })
    .from(routines)
    .where(and(eq(routines.userId, ctx.userId), eq(routines.active, true)))
    .orderBy(asc(routines.rank));
  return rows.filter((r) => r.steps.length > 0).map(({ id, name }) => ({ id, name }));
}
