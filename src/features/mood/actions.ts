"use server";

/**
 * Mood check-in: today's mood (on `daily_logs`), the card's "Not today", the care line and the
 * well-being settings (`user_settings.wellbeing`). Every action is scoped to the signed-in user via
 * `getUserContext()`. Mood is health data: it is never shared through connections or sent to AI.
 */
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { dailyLogs, userSettings } from "@/db/schema";
import type { ISODate } from "@/lib/dates";
import { routineDay } from "@/features/routines/lib/day";
import { getUserContext } from "@/server/context";
import { cleanTags, MOOD_NOTE_MAX, MOOD_TAGS, normalizeWellbeing, type MoodLevel, type MoodTag, type WellbeingSettings } from "./lib/mood";

export type MoodResult = { ok: true } | { ok: false; error: string };

export type TodayMood = { mood: MoodLevel | null; tags: MoodTag[]; note: string };

const level = z.number().int().min(1).max(5);
const checkInSchema = z
  .object({
    mood: level.nullable(),
    tags: z.array(z.enum(MOOD_TAGS)).max(MOOD_TAGS.length),
    note: z.string().max(MOOD_NOTE_MAX),
  })
  .partial()
  .strict();

/**
 * Check-ins and the card's dismissals don't revalidate: the card keeps its own state (tags and a note
 * come after the tap) and Today reads fresh data on the next visit. Settings changes do.
 */
const done = (): MoodResult => ({ ok: true });

function refreshed(): MoodResult {
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Today's check-in, for the dialog and the evening step. */
export async function getTodayMood(): Promise<TodayMood> {
  const ctx = await getUserContext();
  const [row] = await db
    .select({ mood: dailyLogs.mood, tags: dailyLogs.moodTags, note: dailyLogs.moodNote })
    .from(dailyLogs)
    .where(and(eq(dailyLogs.userId, ctx.userId), eq(dailyLogs.date, ctx.today)))
    .limit(1);
  return { mood: (row?.mood ?? null) as MoodLevel | null, tags: cleanTags(row?.tags), note: row?.note ?? "" };
}

/**
 * Save (part of) today's check-in; fields left out stay as they are. `mood: null` clears the
 * check-in (used by undo), together with its tags and note. `day`: the evening wrap-up passes the
 * day it was opened on, so a check-in just after midnight still belongs to the day it describes.
 */
export async function saveMood(input: z.input<typeof checkInSchema>, day?: string): Promise<MoodResult> {
  const parsed = checkInSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const ctx = await getUserContext();
  const { mood, tags, note } = parsed.data;
  const patch: Partial<typeof dailyLogs.$inferInsert> =
    mood === null
      ? { mood: null, moodTags: null, moodNote: null, moodAt: null }
      : {
          ...(mood !== undefined && { mood, moodAt: new Date() }),
          ...(tags !== undefined && { moodTags: cleanTags(tags) }),
          ...(note !== undefined && { moodNote: note.trim() || null }),
        };
  if (Object.keys(patch).length === 0) return { ok: true };
  await db
    .insert(dailyLogs)
    .values({ userId: ctx.userId, date: routineDay(day, ctx.today), ...patch })
    .onConflictDoUpdate({ target: [dailyLogs.userId, dailyLogs.date], set: patch });
  return done();
}

async function patchWellbeing(patch: Partial<WellbeingSettings>) {
  const ctx = await getUserContext();
  const next = normalizeWellbeing({ ...normalizeWellbeing(ctx.settings.wellbeing), ...patch });
  await db.update(userSettings).set({ wellbeing: next }).where(eq(userSettings.userId, ctx.userId));
  return ctx;
}

/** "Not today" on the check-in card (or undo it). */
export async function dismissCheckIn(dismissed = true): Promise<MoodResult> {
  const ctx = await getUserContext();
  await patchWellbeing({ dismissedOn: dismissed ? ctx.today : null });
  return done();
}

/** The care line was read: don't show it again for two weeks. */
export async function closeCareLine(): Promise<MoodResult> {
  const ctx = await getUserContext();
  await patchWellbeing({ careShownOn: ctx.today });
  return done();
}

/** Settings → Well-being: the check-in on Today and in the evening wrap-up. */
export async function setCheckInEnabled(on: boolean): Promise<MoodResult> {
  if (typeof on !== "boolean") return { ok: false, error: "invalid" };
  await patchWellbeing({ checkIn: on });
  return refreshed();
}

export type MoodExportRow = { date: ISODate; mood: MoodLevel; tags: MoodTag[]; note: string | null };

/** All of the user's check-ins, oldest first, for a download. */
export async function exportMoods(): Promise<MoodExportRow[]> {
  const ctx = await getUserContext();
  const rows = await db
    .select({ date: dailyLogs.date, mood: dailyLogs.mood, tags: dailyLogs.moodTags, note: dailyLogs.moodNote })
    .from(dailyLogs)
    .where(and(eq(dailyLogs.userId, ctx.userId), isNotNull(dailyLogs.mood)))
    .orderBy(asc(dailyLogs.date));
  return rows.map((r) => ({ date: r.date, mood: r.mood as MoodLevel, tags: cleanTags(r.tags), note: r.note }));
}

/** Deletes every check-in (mood, tags, note); intentions, energy and reflections stay. */
export async function deleteAllMoods(): Promise<MoodResult> {
  const ctx = await getUserContext();
  await db
    .update(dailyLogs)
    .set({ mood: null, moodTags: null, moodNote: null, moodAt: null })
    .where(and(eq(dailyLogs.userId, ctx.userId), isNotNull(dailyLogs.mood)));
  await patchWellbeing({ careShownOn: null });
  return refreshed();
}

