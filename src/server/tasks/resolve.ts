import "server-only";
/**
 * Find-or-create helpers used by task actions. NOT server actions (they take a userId),
 * so they must never be exported from a "use server" module.
 */
import { and, desc, eq, ilike, ne } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import { db } from "@/db";
import { people, projects } from "@/db/schema";

/** Find a project by (case-insensitive) name or create it. */
export async function resolveProjectId(userId: string, name: string) {
  const existing = await db.query.projects.findFirst({
    where: and(eq(projects.userId, userId), ilike(projects.name, name), ne(projects.status, "done")),
  });
  if (existing) return existing.id;
  const [last] = await db
    .select({ rank: projects.rank })
    .from(projects)
    .where(eq(projects.userId, userId))
    .orderBy(desc(projects.rank))
    .limit(1);
  const [created] = await db
    .insert(projects)
    .values({ userId, name, rank: generateKeyBetween(last?.rank ?? null, null) })
    .returning({ id: projects.id });
  return created!.id;
}

/** Find a person by (case-insensitive) name or create them. */
export async function resolvePersonId(userId: string, name: string) {
  const existing = await db.query.people.findFirst({ where: and(eq(people.userId, userId), ilike(people.name, name)) });
  if (existing) return existing.id;
  const [created] = await db.insert(people).values({ userId, name }).returning({ id: people.id });
  return created!.id;
}

