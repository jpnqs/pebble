"use server";

/**
 * Task helpers that ask Claude with the user's own key (model: Settings → "task helpers").
 * They only suggest: applying a suggestion goes through `@/server/tasks/actions` from the client.
 */
import { and, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { people, projects } from "@/db/schema";
import type { AiResult } from "@/lib/ai/models";
import { weekdayName } from "@/lib/dates";
import { askClaude } from "@/server/ai/claude";
import { getAiConfig } from "@/server/ai/config";
import { getUserContext } from "@/server/context";
import { getInboxTasks, getTask } from "@/server/tasks/queries";
import {
  NUDGE_SYSTEM,
  nudgePrompt,
  nudgeSchema,
  STEPS_SYSTEM,
  stepsPrompt,
  stepsSchema,
  toSteps,
  toTriage,
  TRIAGE_LIMIT,
  TRIAGE_SYSTEM,
  triagePrompt,
  triageSchema,
  type TriageSuggestion,
} from "./lib/ai";

/** Suggests a place, project, people and estimate for each inbox item (one request for all). */
export async function triageInbox(): Promise<AiResult<TriageSuggestion[]>> {
  const ctx = await getUserContext();
  const ai = await getAiConfig(ctx.userId);
  if (!ai.apiKey) return { ok: false, error: "no_key" };
  const [inbox, projectRows, peopleRows] = await Promise.all([
    getInboxTasks(ctx),
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(and(eq(projects.userId, ctx.userId), ne(projects.status, "done")))
      .orderBy(asc(projects.rank)),
    db.select({ name: people.name }).from(people).where(eq(people.userId, ctx.userId)).orderBy(asc(people.name)),
  ]);
  const items = inbox.slice(0, TRIAGE_LIMIT).map((t) => ({ id: t.id, title: t.title, people: t.people.map((p) => p.name) }));
  if (items.length === 0) return { ok: false, error: "empty" };

  const result = await askClaude({
    apiKey: ai.apiKey,
    model: ai.tasksModel,
    effort: "low",
    // ~100 tokens per item plus a little room to think.
    maxTokens: Math.min(1500 + items.length * 150, 8000),
    system: TRIAGE_SYSTEM,
    prompt: triagePrompt(items, {
      today: ctx.today,
      weekday: weekdayName(ctx.today),
      weekStartsOn: ctx.weekStartsOn,
      projects: projectRows.map((p) => p.name),
      people: peopleRows.map((p) => p.name),
    }),
    schema: triageSchema,
  });
  if (!result.ok) return result;
  return {
    ok: true,
    data: toTriage(result.data, items, {
      today: ctx.today,
      weekStartsOn: ctx.weekStartsOn,
      projects: projectRows,
      people: peopleRows,
    }),
  };
}

/** Suggests a few concrete steps (subtasks) for a task. */
export async function suggestSteps(taskId: string): Promise<AiResult<string[]>> {
  const id = z.uuid().safeParse(taskId);
  if (!id.success) return { ok: false, error: "failed" };
  const ctx = await getUserContext();
  const ai = await getAiConfig(ctx.userId);
  if (!ai.apiKey) return { ok: false, error: "no_key" };
  const task = await getTask(ctx, id.data);
  if (!task) return { ok: false, error: "failed" };
  const existing = task.subtasks.filter((s) => s.status !== "cancelled").map((s) => s.title);

  const result = await askClaude({
    apiKey: ai.apiKey,
    model: ai.tasksModel,
    effort: "low",
    maxTokens: 1500,
    system: STEPS_SYSTEM,
    prompt: stepsPrompt({ title: task.title, notes: task.notes ?? "", project: task.project?.name ?? null, existing }),
    schema: stepsSchema,
  });
  if (!result.ok) return result;
  const steps = toSteps(result.data, existing);
  return steps.length ? { ok: true, data: steps } : { ok: false, error: "empty" };
}

/** Drafts a short follow-up message to someone the user is waiting on. Sends nothing. */
export async function draftNudge(taskId: string, personId: string, daysWaiting: number | null): Promise<AiResult<string>> {
  const ids = z.object({ taskId: z.uuid(), personId: z.uuid() }).safeParse({ taskId, personId });
  if (!ids.success) return { ok: false, error: "failed" };
  const ctx = await getUserContext();
  const ai = await getAiConfig(ctx.userId);
  if (!ai.apiKey) return { ok: false, error: "no_key" };
  const task = await getTask(ctx, ids.data.taskId);
  const person = task?.people.find((p) => p.id === ids.data.personId);
  if (!task || !person) return { ok: false, error: "failed" };

  const result = await askClaude({
    apiKey: ai.apiKey,
    model: ai.tasksModel,
    effort: "low",
    maxTokens: 1000,
    system: NUDGE_SYSTEM,
    prompt: nudgePrompt({
      task: task.title,
      person: person.name,
      daysWaiting: typeof daysWaiting === "number" ? Math.max(0, Math.min(Math.round(daysWaiting), 3650)) : null,
      sender: ctx.user.name?.split(" ")[0] || ctx.user.name || "",
    }),
    schema: nudgeSchema,
  });
  if (!result.ok) return result;
  const message = result.data.message.trim().slice(0, 2000);
  return message ? { ok: true, data: message } : { ok: false, error: "empty" };
}
