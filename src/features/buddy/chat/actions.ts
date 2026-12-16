"use server";

/**
 * The chat's "since last time" starter: two counts from data Pebble already keeps, scoped to the
 * signed-in user. No AI call: the starter is only a prefilled message until the user sends it.
 */
import { and, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { taskPeople, tasks } from "@/db/schema";
import { addDaysISO, dayBoundsIn } from "@/lib/dates";
import { getUserContext } from "@/server/context";
import { sinceDay, type SinceCounts } from "./starter";

const isoDay = /^\d{4}-\d{2}-\d{2}$/;

/** Tasks finished yesterday, and tasks waited on that got done since `lastOpened` (a day, device's own). */
export async function getSinceLastTime(lastOpened: string): Promise<SinceCounts> {
  const ctx = await getUserContext();
  const tz = ctx.settings.timezone;
  const today = ctx.today;
  const from = isoDay.test(lastOpened) && lastOpened < today ? sinceDay(lastOpened, today) : addDaysISO(today, -1);
  const [yStart, yEnd] = dayBoundsIn(addDaysISO(today, -1), tz);
  const [since] = dayBoundsIn(from, tz);
  const done = and(eq(tasks.userId, ctx.userId), eq(tasks.status, "done"), isNull(tasks.parentId));
  const waitedOn = db.select({ id: taskPeople.taskId }).from(taskPeople).where(eq(taskPeople.role, "waiting_on"));
  const [row] = await db
    .select({
      finishedYesterday: sql<number>`count(*) filter (where ${and(gte(tasks.completedAt, yStart), lt(tasks.completedAt, yEnd))})::int`,
      cameBack: sql<number>`count(*) filter (where ${and(gte(tasks.completedAt, since), inArray(tasks.id, waitedOn))})::int`,
    })
    .from(tasks)
    .where(and(done, gte(tasks.completedAt, since < yStart ? since : yStart)));
  return { finishedYesterday: row?.finishedYesterday ?? 0, cameBack: row?.cameBack ?? 0 };
}
