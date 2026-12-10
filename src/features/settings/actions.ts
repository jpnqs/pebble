"use server";

/**
 * Settings mutations. Every action is scoped to the signed-in user via `getUserContext()`
 * and revalidates the app layout so views pick up the new timezone, capacity, etc.
 */
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { userSettings } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getUserContext } from "@/server/context";

export type ActionResult = { ok: true } | { ok: false; error: string };

const hhmm = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)
  .transform((v) => v.slice(0, 5));

const timezone = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Unknown timezone");

const weekday = z.number().int().min(0).max(6);

const settingsPatch = z
  .object({
    timezone,
    weekStartsOn: z.union([z.literal(0), z.literal(1)]),
    /** Minutes; 1–12 hours in 30-minute steps. */
    dailyCapacityMin: z.number().int().min(60).max(720).multipleOf(30),
    morningRoutineTime: hhmm,
    eveningRoutineTime: hhmm,
    weeklyReviewDay: weekday,
  })
  .partial()
  .strict();

export type SettingsPatch = z.input<typeof settingsPatch>;

/** Update one or more planning preferences. */
export async function updateSettings(patch: SettingsPatch): Promise<ActionResult> {
  const parsed = settingsPatch.safeParse(patch);
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (Object.keys(parsed.data).length === 0) return { ok: true };
  const { userId } = await getUserContext();
  await db
    .update(userSettings)
    .set(parsed.data)
    .where(eq(userSettings.userId, userId));
  revalidatePath("/", "layout");
  return { ok: true };
}

const profilePatch = z.object({ name: z.string().trim().min(1).max(120) }).strict();

/** Update the display name. */
export async function updateProfile(patch: { name: string }): Promise<ActionResult> {
  const parsed = profilePatch.safeParse(patch);
  if (!parsed.success) return { ok: false, error: "invalid" };
  await getUserContext();
  await auth.api.updateUser({ body: { name: parsed.data.name }, headers: await headers() });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Saved timezone, for the client-side timezone check. Read-only. */
export async function getSavedTimezone(): Promise<string> {
  const { settings } = await getUserContext();
  return settings.timezone;
}
