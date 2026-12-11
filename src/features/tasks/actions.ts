"use server";

/** Read-only task reads for client components (writes go through `@/server/tasks/actions`). */
import { z } from "zod";
import { hasAiKey } from "@/server/ai/config";
import { getUserContext } from "@/server/context";
import { getTask } from "@/server/tasks/queries";

/** A task with its subtasks, plus the "when" context the detail panel needs. */
export async function getTaskDetail(id: string) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return null;
  const ctx = await getUserContext();
  const [task, ai] = await Promise.all([getTask(ctx, parsed.data), hasAiKey(ctx.userId)]);
  if (!task) return null;
  return { task, ctx: { today: ctx.today, weekStartsOn: ctx.weekStartsOn }, ai };
}

export type TaskDetail = NonNullable<Awaited<ReturnType<typeof getTaskDetail>>>;
