import "server-only";
/**
 * Week reads for server components (they take a context with the userId), so never re-export them
 * from a "use server" module.
 */
import { and, eq, gte, isNull, lt, lte, or } from "drizzle-orm";
import { tasks } from "@/db/schema";
import { addDaysISO, dayBoundsIn, type ISODate } from "@/lib/dates";
import type { UserContext } from "@/server/context";
import { listTasks, type TaskView } from "@/server/tasks/queries";
import { movedProjects } from "./lib/last-week";

export type LastWeek = {
  weekStart: ISODate;
  finished: number;
  /** Projects that moved forward the most. */
  moved: string[];
  /** Still open on one of last week's days or in its tray. */
  leftovers: TaskView[];
};

/** What happened last week, for the card on top of This Week. */
export async function getLastWeek(ctx: UserContext): Promise<LastWeek> {
  const weekStart = addDaysISO(ctx.weekStart, -7);
  const weekEnd = addDaysISO(weekStart, 6);
  const [from] = dayBoundsIn(weekStart, ctx.settings.timezone);
  const [, to] = dayBoundsIn(weekEnd, ctx.settings.timezone);
  const [finished, leftovers] = await Promise.all([
    listTasks(ctx, and(eq(tasks.status, "done"), gte(tasks.completedAt, from), lt(tasks.completedAt, to), isNull(tasks.parentId)), {
      includeDone: true,
    }),
    listTasks(
      ctx,
      and(
        eq(tasks.list, "active"),
        or(and(gte(tasks.scheduledDate, weekStart), lte(tasks.scheduledDate, weekEnd)), eq(tasks.scheduledWeek, weekStart)),
      ),
    ),
  ]);
  return { weekStart, finished: finished.length, moved: movedProjects(finished), leftovers };
}
