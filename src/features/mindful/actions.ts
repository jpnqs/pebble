"use server";

/**
 * Mindful moments: reminder settings (on user_settings.mindful) and logged stand-ups and walks
 * (completed routine_runs with key "stand" / "walk", so they show in the rhythm dots). Every action
 * is scoped to the signed-in user via `getUserContext()`.
 */
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { routineRuns, tasks, userSettings } from "@/db/schema";
import { layoutTimeline } from "@/features/week/lib/timeline";
import type { ISODate } from "@/lib/dates";
import { getUserContext, type UserContext } from "@/server/context";
import { listTasks } from "@/server/tasks/queries";
import { MOMENT_KINDS, normalizeMindful, windowFromBlocks, type MindfulSettings } from "./lib/schedule";

export type MindfulResult = { ok: true } | { ok: false; error: string };

export type MindfulState = {
  settings: MindfulSettings;
  timeZone: string;
  today: ISODate;
  /** Today's timed tasks as minutes since midnight: reminders wait while one is running. */
  blocks: { start: number; end: number }[];
};

/** Today's timed tasks as minutes since midnight. Not exported: it takes a context. */
async function todayBlocks(ctx: UserContext) {
  const timed = await listTasks(ctx, and(eq(tasks.list, "active"), eq(tasks.scheduledDate, ctx.today), isNotNull(tasks.scheduledTime)));
  return layoutTimeline(timed).map(({ start, end }) => ({ start, end }));
}

/** What the reminder host needs: settings, timezone and today's timed blocks. */
export async function getMindfulState(): Promise<MindfulState> {
  const ctx = await getUserContext();
  const settings = normalizeMindful(ctx.settings.mindful);
  return {
    settings,
    timeZone: ctx.settings.timezone,
    today: ctx.today,
    blocks: MOMENT_KINDS.some((k) => settings.reminders[k].on) ? await todayBlocks(ctx) : [],
  };
}

/** The span of today's timed tasks as a reminder window, or null when there are none (Settings). */
export async function getTimedWindow(): Promise<{ windowStart: string; windowEnd: string } | null> {
  const ctx = await getUserContext();
  return windowFromBlocks(await todayBlocks(ctx));
}

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const reminder = z.object({ on: z.boolean(), everyMin: z.number().int().min(10).max(480) }).strict();
const settingsSchema = z
  .object({
    windowStart: hhmm,
    windowEnd: hhmm,
    days: z.array(z.number().int().min(0).max(6)).max(7),
    reminders: z.object({ breathe: reminder, stand: reminder, walk: reminder }).strict(),
  })
  .strict();

/** Replace the reminder settings. */
export async function saveMindfulSettings(input: MindfulSettings): Promise<MindfulResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { userId } = await getUserContext();
  await db
    .update(userSettings)
    .set({ mindful: normalizeMindful(parsed.data) })
    .where(eq(userSettings.userId, userId));
  revalidatePath("/settings");
  return { ok: true };
}

const loggable = z.enum(["stand", "walk"]);

/** Note a stand-up or walk for today (counts in the rhythm dots; nothing else depends on it). */
export async function logMoment(kind: "stand" | "walk"): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const parsed = loggable.safeParse(kind);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const ctx = await getUserContext();
  const [row] = await db
    .insert(routineRuns)
    .values({
      userId: ctx.userId,
      routineKey: parsed.data,
      date: ctx.today,
      completedAt: new Date(),
      data: { moment: true },
    })
    .returning({ id: routineRuns.id });
  revalidatePath("/routines");
  return { ok: true, id: row!.id };
}

/** Undo a logged stand-up or walk (only those: never another routine's run). */
export async function unlogMoment(id: string): Promise<MindfulResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const ctx = await getUserContext();
  await db
    .delete(routineRuns)
    .where(
      and(
        eq(routineRuns.id, parsed.data),
        eq(routineRuns.userId, ctx.userId),
        inArray(routineRuns.routineKey, loggable.options),
      ),
    );
  revalidatePath("/routines");
  return { ok: true };
}
