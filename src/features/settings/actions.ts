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
import { normalizeNavLayout, type NavLayout } from "@/components/shell/nav-layout";
import { isModelChoice, type AiModelInfo, type AiResult } from "@/lib/ai/models";
import { auth } from "@/lib/auth";
import { checkApiKey, listModels } from "@/server/ai/claude";
import { getAiConfig, hasAiKey, writeAiSettings } from "@/server/ai/config";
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

const navLayoutInput = z
  .object({
    order: z.array(z.string()).max(40),
    hidden: z.array(z.string()).max(40),
    tabs: z.array(z.string()).max(10),
  })
  .strict();

/** Replace the sidebar and phone tab bar layout (normalized before it's stored). */
export async function saveNavLayout(input: NavLayout): Promise<ActionResult> {
  const parsed = navLayoutInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { userId } = await getUserContext();
  await db
    .update(userSettings)
    .set({ nav: normalizeNavLayout(parsed.data) })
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

// ── AI (bring your own key) ──────────────────────────────────────────────────

export type AiKeyResult = { ok: true; hint: string } | { ok: false; error: "invalid" | "invalid_key" | "unreachable" };

const apiKeySchema = z.string().trim().min(20).max(400).regex(/^\S+$/);

/** Checks the key with Anthropic (no tokens spent), then stores it encrypted. */
export async function saveAiKey(key: string): Promise<AiKeyResult> {
  const parsed = apiKeySchema.safeParse(key);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { userId } = await getUserContext();
  const check = await checkApiKey(parsed.data);
  if (!check.ok) return { ok: false, error: check.error === "invalid_key" ? "invalid_key" : "unreachable" };
  await writeAiSettings(userId, { apiKey: parsed.data });
  revalidatePath("/", "layout");
  return { ok: true, hint: parsed.data.slice(-4) };
}

/** Whether the signed-in user saved an Anthropic key (for showing AI buttons). */
export async function aiAvailable(): Promise<boolean> {
  const { userId } = await getUserContext();
  return hasAiKey(userId);
}

/** Models the user's key can use (from Anthropic's Models API; no tokens spent). */
export async function listAiModels(): Promise<AiResult<AiModelInfo[]>> {
  const { userId } = await getUserContext();
  const { apiKey } = await getAiConfig(userId);
  if (!apiKey) return { ok: false, error: "no_key" };
  return listModels(apiKey);
}

export async function removeAiKey(): Promise<ActionResult> {
  const { userId } = await getUserContext();
  await writeAiSettings(userId, { apiKey: null });
  revalidatePath("/", "layout");
  return { ok: true };
}

const aiModel = z.string().refine(isModelChoice);
const aiPatch = z
  .object({
    quickAddEnabled: z.boolean(),
    quickAddModel: aiModel,
    meetingsModel: aiModel,
    tasksModel: aiModel,
    projectsModel: aiModel,
    chatModel: aiModel,
  })
  .partial()
  .strict();

export type AiSettingsPatch = z.input<typeof aiPatch>;

export async function updateAiSettings(patch: AiSettingsPatch): Promise<ActionResult> {
  const parsed = aiPatch.safeParse(patch);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { userId } = await getUserContext();
  await writeAiSettings(userId, parsed.data);
  return { ok: true };
}
