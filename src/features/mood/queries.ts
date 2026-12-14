import "server-only";
import { and, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { dailyLogs } from "@/db/schema";
import { addDaysISO, nowTimeIn } from "@/lib/dates";
import type { UserContext } from "@/server/context";
import { CARE_WINDOW_DAYS, isMoodLevel, needsCare, normalizeWellbeing, showCheckInCard } from "./lib/mood";

/** What the mood slot on Today shows: the care line (first), the check-in card, both or neither. */
export type MoodCardState = { care: boolean; checkIn: boolean };

export async function getMoodCardState(ctx: UserContext): Promise<MoodCardState> {
  const settings = normalizeWellbeing(ctx.settings.wellbeing);
  if (!settings.checkIn) return { care: false, checkIn: false };
  const recent = await db
    .select({ date: dailyLogs.date, mood: dailyLogs.mood })
    .from(dailyLogs)
    .where(and(eq(dailyLogs.userId, ctx.userId), gte(dailyLogs.date, addDaysISO(ctx.today, -(CARE_WINDOW_DAYS - 1)))));
  const care = needsCare({ recent, today: ctx.today, careShownOn: settings.careShownOn });
  const answeredToday = recent.some((d) => d.date === ctx.today && isMoodLevel(d.mood));
  const show = showCheckInCard({
    settings,
    today: ctx.today,
    now: nowTimeIn(ctx.settings.timezone),
    morningTime: ctx.settings.morningRoutineTime,
    answeredToday,
  });
  return { care, checkIn: show };
}
