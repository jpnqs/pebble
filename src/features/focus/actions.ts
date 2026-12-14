"use server";

/** Focus session reads and writes, always scoped to the signed-in user. */
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { focusSessions, tasks } from "@/db/schema";
import { dayBoundsIn } from "@/lib/dates";
import { getUserContext } from "@/server/context";
import { getTodayTasks } from "@/server/tasks/queries";
import { orderCandidates, type FocusCandidate } from "./lib/session";

export type FocusActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

/** Today's open tasks to pick from (focus tasks first) and minutes already focused today. */
export async function getFocusCandidates(): Promise<{ tasks: FocusCandidate[]; focusedToday: number }> {
  const ctx = await getUserContext();
  const [{ today, leftovers }, focusedToday] = await Promise.all([getTodayTasks(ctx), minutesToday(ctx.userId, ctx.today, ctx.settings.timezone)]);
  const list = [
    ...today.map((t) => ({ id: t.id, title: t.title, focus: t.focusDate === ctx.today, leftover: false })),
    ...leftovers.map((t) => ({ id: t.id, title: t.title, focus: false, leftover: true })),
  ];
  return { tasks: orderCandidates(list), focusedToday };
}

async function minutesToday(userId: string, today: string, timezone: string) {
  const [start, end] = dayBoundsIn(today, timezone);
  const [row] = await db
    .select({ minutes: sql<number>`coalesce(sum(${focusSessions.minutes}), 0)::int` })
    .from(focusSessions)
    .where(and(eq(focusSessions.userId, userId), gte(focusSessions.startedAt, start), lt(focusSessions.startedAt, end)));
  return row?.minutes ?? 0;
}

const sessionInput = z.object({
  taskId: z.uuid(),
  startedAt: z.number().int().positive(),
  minutes: z.number().int().min(1).max(24 * 60),
  plannedMin: z.number().int().min(1).max(24 * 60).nullable(),
  completedTask: z.boolean(),
});

/** Saves a finished session. A task that's gone by now is saved without it. */
export async function saveFocusSession(input: z.input<typeof sessionInput>): Promise<FocusActionResult> {
  try {
    const ctx = await getUserContext();
    const data = sessionInput.parse(input);
    const owned = await db.query.tasks.findFirst({
      columns: { id: true },
      where: and(eq(tasks.id, data.taskId), eq(tasks.userId, ctx.userId)),
    });
    const endedAt = new Date();
    // Never trust the device clock to put a session in the future.
    const startedAt = new Date(Math.min(data.startedAt, endedAt.getTime()));
    await db.insert(focusSessions).values({
      userId: ctx.userId,
      taskId: owned?.id ?? null,
      startedAt,
      endedAt,
      minutes: data.minutes,
      plannedMin: data.plannedMin,
      completedTask: data.completedTask,
    });
    return { ok: true, data: null };
  } catch (e) {
    console.error(e);
    return { ok: false, error: e instanceof z.ZodError ? "invalid" : "failed" };
  }
}

/** How often and how long a task was focused on (for the task detail panel). */
export async function getTaskFocusStats(taskId: string): Promise<{ sessions: number; minutes: number }> {
  const ctx = await getUserContext();
  const id = z.uuid().parse(taskId);
  const [row] = await db
    .select({
      sessions: sql<number>`count(*)::int`,
      minutes: sql<number>`coalesce(sum(${focusSessions.minutes}), 0)::int`,
    })
    .from(focusSessions)
    .where(and(eq(focusSessions.userId, ctx.userId), eq(focusSessions.taskId, id)));
  return { sessions: row?.sessions ?? 0, minutes: row?.minutes ?? 0 };
}
