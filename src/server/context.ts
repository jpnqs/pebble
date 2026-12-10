import "server-only";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { userSettings, type UserSettings } from "@/db/schema";
import { todayIn, weekStartOf, type ISODate } from "@/lib/dates";
import { requireUser } from "@/lib/session";
import type { PlacementContext } from "@/lib/tasks/placement";

export type UserContext = PlacementContext & {
  userId: string;
  user: Awaited<ReturnType<typeof requireUser>>;
  settings: UserSettings;
  weekStart: ISODate;
};

/** Settings row for a user, created with defaults on first access. */
export async function getSettings(userId: string): Promise<UserSettings> {
  const existing = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });
  if (existing) return existing;
  const [created] = await db.insert(userSettings).values({ userId }).onConflictDoNothing().returning();
  return created ?? (await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) }))!;
}

/**
 * Everything server code needs about "who and when": the signed-in user (redirects otherwise),
 * their settings, and today's date / week start in their timezone. Deduplicated per request.
 */
export const getUserContext = cache(async (): Promise<UserContext> => {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  const today = todayIn(settings.timezone);
  return {
    userId: user.id,
    user,
    settings,
    today,
    weekStartsOn: settings.weekStartsOn,
    weekStart: weekStartOf(today, settings.weekStartsOn),
  };
});
