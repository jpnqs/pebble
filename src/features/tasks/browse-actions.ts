"use server";

/**
 * Paging for the All tasks view: the next slice of tasks for a filter query string.
 * Scoped to the signed-in user; the filters are re-parsed here, never trusted from the client.
 */
import { parseFilters } from "@/lib/tasks/filters";
import { getUserContext } from "@/server/context";
import { browseTasks, type BrowseResult } from "@/server/tasks/browse";

export async function loadTaskPage(query: string, offset: number): Promise<BrowseResult> {
  const ctx = await getUserContext();
  const filters = parseFilters(new URLSearchParams(typeof query === "string" ? query.slice(0, 4000) : ""));
  return browseTasks(ctx, filters, { offset: typeof offset === "number" ? offset : 0 });
}
