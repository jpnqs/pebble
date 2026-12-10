"use server";

import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { people, projects } from "@/db/schema";
import { getUserContext } from "@/server/context";

export type QuickAddOption = { id: string; name: string };

export type QuickAddOptionsData = {
  /** The user's "today" and week start, so the client parser agrees with the server. */
  today: string;
  weekStartsOn: number;
  projects: QuickAddOption[];
  people: QuickAddOption[];
};

/** Read-only: autocomplete data for quick add (open projects + people of the signed-in user). */
export async function listQuickAddOptions(): Promise<QuickAddOptionsData> {
  const ctx = await getUserContext();
  const [projectRows, peopleRows] = await Promise.all([
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(and(eq(projects.userId, ctx.userId), ne(projects.status, "done")))
      .orderBy(asc(projects.rank)),
    db
      .select({ id: people.id, name: people.name })
      .from(people)
      .where(eq(people.userId, ctx.userId))
      .orderBy(asc(people.name)),
  ]);
  return { today: ctx.today, weekStartsOn: ctx.weekStartsOn, projects: projectRows, people: peopleRows };
}
