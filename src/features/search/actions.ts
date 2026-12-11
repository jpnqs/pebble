"use server";

/**
 * Palette search: tasks, projects and people whose name contains every typed word.
 * Always scoped to the signed-in user; returns only what the palette shows (titles and names).
 */
import { and, asc, desc, eq, ilike, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { people, projects, tasks } from "@/db/schema";
import { getUserContext } from "@/server/context";
import { searchPatterns } from "./lib/query";

export type PaletteResults = {
  tasks: { id: string; title: string; done: boolean; project: { name: string; color: string } | null }[];
  projects: { id: string; name: string; color: string; status: string }[];
  people: { id: string; name: string; team: string | null; isTeam: boolean }[];
};

const LIMITS = { tasks: 7, projects: 4, people: 4 };
const EMPTY: PaletteResults = { tasks: [], projects: [], people: [] };

/** Every pattern must match one of the columns. */
function allWords(patterns: string[], ...columns: Parameters<typeof ilike>[0][]): SQL {
  return and(...patterns.map((p) => or(...columns.map((c) => ilike(c, p)))!))!;
}

export async function searchPalette(query: string): Promise<PaletteResults> {
  if (typeof query !== "string") return EMPTY;
  const patterns = searchPatterns(query);
  if (patterns.length === 0) return EMPTY;
  const { userId } = await getUserContext();

  const [taskRows, projectRows, peopleRows] = await Promise.all([
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        status: tasks.status,
        projectName: projects.name,
        projectColor: projects.color,
      })
      .from(tasks)
      .leftJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(eq(tasks.userId, userId), ne(tasks.status, "cancelled"), allWords(patterns, tasks.title)))
      // Open tasks first, then the most recently touched.
      .orderBy(sql`${tasks.status} = 'open' desc`, desc(tasks.updatedAt))
      .limit(LIMITS.tasks),
    db
      .select({ id: projects.id, name: projects.name, color: projects.color, status: projects.status })
      .from(projects)
      .where(and(eq(projects.userId, userId), allWords(patterns, projects.name)))
      .orderBy(sql`${projects.status} = 'active' desc`, asc(projects.name))
      .limit(LIMITS.projects),
    db
      .select({ id: people.id, name: people.name, team: people.team, isTeam: people.isTeam })
      .from(people)
      .where(and(eq(people.userId, userId), allWords(patterns, people.name, people.team)))
      .orderBy(asc(people.name))
      .limit(LIMITS.people),
  ]);

  return {
    tasks: taskRows.map((r) => ({
      id: r.id,
      title: r.title,
      done: r.status === "done",
      project: r.projectName ? { name: r.projectName, color: r.projectColor ?? "slate" } : null,
    })),
    projects: projectRows,
    people: peopleRows,
  };
}
