/**
 * Small AI helpers for tasks: inbox triage, step suggestions and nudge drafts. Schemas, prompts and
 * the pure mapping from Claude's answers. Prompts send only what each job needs (titles, names),
 * to keep requests small. Shared by the server actions and tests; no server imports.
 */
import { z } from "zod/v4";
import type { ISODate } from "@/lib/dates";
import type { Placement } from "@/lib/tasks/placement";
import { aiTaskSchema, toDrafts } from "@/features/quick-add/ai-draft";

const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "(none)");
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

// ── Inbox triage ─────────────────────────────────────────────────────────────

/** Most inbox items Claude sees per request (oldest first). */
export const TRIAGE_LIMIT = 40;

export const triageSchema = z.object({
  items: z.array(
    aiTaskSchema
      .omit({ title: true, notes: true, time: true })
      .extend({ n: z.number().int().describe("The item's number from the list.") }),
  ),
});

export const TRIAGE_SYSTEM = `You sort the inbox of a personal planner. For each numbered item suggest when to do it,
which of the user's existing projects it belongs to, who is involved, and effort if obvious.
Only use what the title implies; never invent people. Ideas and "maybe later" items => 'someday'; things to do
soon without a day => 'this_week' or 'anytime'. If nothing useful can be said, use when='inbox' and null fields.
Projects: only exact names from the list, else null. Keep it quick and plain.`;

export type TriageItem = { id: string; title: string; people: string[] };

export function triagePrompt(
  items: TriageItem[],
  ctx: { today: ISODate; weekday: string; weekStartsOn: number; projects: string[]; people: string[] },
) {
  const lines = items.map(
    (item, i) => `${i + 1}. ${clip(item.title, 200)}${item.people.length ? ` (with: ${item.people.join(", ")})` : ""}`,
  );
  return `Today is ${ctx.weekday}, ${ctx.today}. Weeks start on ${ctx.weekStartsOn === 0 ? "Sunday" : "Monday"}.
Projects:
${list(ctx.projects)}
People:
${list(ctx.people)}

Inbox:
${lines.join("\n")}`;
}

/** A suggested change for one inbox task. Only fields Claude actually suggested are set. */
export type TriageSuggestion = {
  id: string;
  title: string;
  placement: Placement;
  projectId?: string;
  projectName?: string;
  dueDate?: string;
  estimateMin?: number;
  priority?: number;
  /** People to add (existing links are kept). */
  people: { name: string; role: "related" | "waiting_on"; followUpDate?: string }[];
};

/** Maps Claude's answer onto the inbox tasks, the user's projects and people. Pure. */
export function toTriage(
  output: z.infer<typeof triageSchema>,
  items: TriageItem[],
  ctx: { today: ISODate; weekStartsOn: number; projects: { id: string; name: string }[]; people: { name: string }[] },
): TriageSuggestion[] {
  const seen = new Set<number>();
  const result: TriageSuggestion[] = [];
  for (const answer of output.items) {
    const item = items[answer.n - 1];
    if (!item || seen.has(answer.n)) continue;
    seen.add(answer.n);
    const [draft] = toDrafts({ tasks: [{ ...answer, title: item.title, notes: null, time: null }] }, ctx);
    if (!draft) continue;
    const { input } = draft;
    const already = new Set(item.people.map((p) => p.toLowerCase()));
    const suggestion: TriageSuggestion = {
      id: item.id,
      title: item.title,
      placement: input.placement,
      // Triage never creates projects: unknown names are dropped.
      ...(input.projectId && { projectId: input.projectId, projectName: draft.projectName }),
      ...(input.dueDate && { dueDate: input.dueDate }),
      ...(input.estimateMin && { estimateMin: input.estimateMin }),
      ...(input.priority && { priority: input.priority }),
      people: (input.people ?? [])
        .filter((p) => p.name && !already.has(p.name.toLowerCase()))
        .map((p) => ({
          name: p.name!,
          role: p.role ?? "related",
          ...(p.followUpDate && { followUpDate: p.followUpDate }),
        })),
    };
    const changes =
      suggestion.placement.kind !== "inbox" ||
      suggestion.projectId ||
      suggestion.dueDate ||
      suggestion.estimateMin ||
      suggestion.priority ||
      suggestion.people.length;
    if (changes) result.push(suggestion);
  }
  return result;
}

// ── Steps (subtasks) ─────────────────────────────────────────────────────────

export const stepsSchema = z.object({
  steps: z
    .array(z.string().describe("One concrete next action, imperative, at most ~60 characters, in the task's language."))
    .describe("3 to 7 steps in order. Fewer if the task is small."),
});

export const STEPS_SYSTEM = `You break a task from a personal planner into a few concrete, doable steps.
Keep steps short and practical, in the language of the task. Skip steps that already exist.`;

export function stepsPrompt(task: { title: string; notes: string; project: string | null; existing: string[] }) {
  return `Task: ${clip(task.title, 300)}${task.project ? `\nProject: ${task.project}` : ""}${
    task.notes.trim() ? `\nNotes:\n${clip(task.notes.trim(), 1500)}` : ""
  }${task.existing.length ? `\nExisting steps:\n${list(task.existing.map((s) => clip(s, 100)))}` : ""}`;
}

/** Cleans Claude's steps: trimmed, unique, not already there, at most 7. Pure. */
export function toSteps(output: z.infer<typeof stepsSchema>, existing: string[]) {
  const seen = new Set(existing.map((s) => s.trim().toLowerCase()));
  return output.steps
    .map((s) => s.trim().replace(/^[-*\d.)\s]+/, "").slice(0, 200))
    .filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()))
    .slice(0, 7);
}

// ── Nudge drafts ─────────────────────────────────────────────────────────────

export const nudgeSchema = z.object({
  message: z.string().describe("The message, ready to send: 2-4 short sentences, no subject line, no placeholders."),
});

export const NUDGE_SYSTEM = `You write short, friendly follow-up messages for a busy professional who is waiting on
someone. Warm, direct and polite, never passive-aggressive. Write in the language of the task title.
Mention what is needed and, if useful, ask for a rough date. Sign with the sender's first name.`;

export function nudgePrompt(ctx: { task: string; person: string; daysWaiting: number | null; sender: string }) {
  return `Waiting on: ${ctx.person}
For: ${clip(ctx.task, 300)}
Waiting for: ${ctx.daysWaiting === null ? "a while" : `${ctx.daysWaiting} day(s)`}
Sender: ${ctx.sender}`;
}
