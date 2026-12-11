/**
 * AI quick add: the structure Claude fills in, the prompt around it, and the pure mapping from
 * Claude's answer to `createTask` input. Shared by the server action and tests; no server imports.
 */
import { z } from "zod/v4";
import { addDaysISO, weekStartOf, type ISODate } from "@/lib/dates";
import type { Placement } from "@/lib/tasks/placement";
import type { CreateTaskInput } from "@/server/tasks/actions";
import { findProject } from "./build-input";

export const aiTaskSchema = z.object({
  title: z.string().describe("Short, specific task title in the user's language, imperative, at most ~80 characters."),
  notes: z
    .string()
    .nullable()
    .describe("A brief summary of extra context worth keeping (Markdown bullets allowed). Null when the title says it all."),
  when: z
    .enum(["inbox", "today", "tomorrow", "date", "this_week", "next_week", "week_of", "anytime", "someday"])
    .describe(
      "When to do it. 'date' needs `date`. 'week_of' (some day in a given week) needs `date` inside that week. 'anytime' = no date but not inbox. 'inbox' when nothing about timing is said.",
    ),
  date: z.string().nullable().describe("YYYY-MM-DD for when='date' or 'week_of', else null."),
  time: z.string().nullable().describe("Start time HH:MM (24h) if a time of day is mentioned, else null."),
  dueDate: z.string().nullable().describe("YYYY-MM-DD hard deadline if one is mentioned (by/until/due), else null."),
  estimateMinutes: z.number().int().nullable().describe("Effort in minutes if mentioned or clearly implied, else null."),
  priority: z.enum(["none", "low", "medium", "high"]).describe("'high' only for urgent/important wording."),
  project: z
    .string()
    .nullable()
    .describe("Exact name of one of the user's projects if the text is clearly about it; a new name only if the user explicitly names a project; else null."),
  people: z
    .array(
      z.object({
        name: z.string().describe("Use the exact spelling from the user's people list when it is the same person."),
        role: z
          .enum(["related", "waiting_on"])
          .describe("'waiting_on' when the user is blocked by or waiting for this person to deliver something; else 'related'."),
        followUpDate: z.string().nullable().describe("YYYY-MM-DD to nudge them, for waiting_on only, if implied; else null."),
      }),
    )
    .describe("People or teams involved."),
});

export const aiQuickAddSchema = z.object({
  tasks: z
    .array(aiTaskSchema)
    .describe("Usually one task. Several only when the text clearly lists separate things to do."),
});

export type AiQuickAddOutput = z.infer<typeof aiQuickAddSchema>;

export const QUICK_ADD_SYSTEM = `You turn a quick note from a personal planner into well-formed tasks.
The note may be typed or dictated, messy, in any language, and may mention dates, times, effort, deadlines,
projects and people. Extract what is there; never invent facts, dates or people that are not implied.

Rules:
- Title: what to do, short and concrete, in the note's language. Move background details into notes.
- Resolve relative dates ("tomorrow", "Friday", "next week", "in 3 days", "end of month") against the
  given today and week start. A weekday without "next" means its next occurrence (today counts if it is that day).
- "Blocked by X", "waiting for X", "X still owes me", "once X sends" => X is waiting_on.
- Someone to talk to, ask, or do it with => related.
- Match projects and people against the given lists (case and small spelling differences don't matter).
- Prefer one task. Split only when the note clearly asks for several independent things.`;

export type QuickAddAiContext = {
  today: ISODate;
  weekday: string;
  weekStartsOn: number;
  timezone: string;
  projects: string[];
  people: string[];
};

export function quickAddPrompt(text: string, ctx: QuickAddAiContext) {
  const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "(none)");
  return `Today is ${ctx.weekday}, ${ctx.today} (timezone ${ctx.timezone}). Weeks start on ${
    ctx.weekStartsOn === 0 ? "Sunday" : "Monday"
  }.

The user's projects:
${list(ctx.projects)}

The user's people and teams:
${list(ctx.people)}

<note>
${text}
</note>`;
}

/** A task Claude suggested, ready for `createTask` and for showing in the review list. */
export type AiDraft = {
  input: CreateTaskInput & { title: string; placement: Placement };
  projectName?: string;
  newProject: boolean;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const validDate = (d: string | null | undefined): ISODate | null => (d && ISO.test(d) && !Number.isNaN(Date.parse(d)) ? d : null);
const PRIORITY = { none: 0, low: 1, medium: 2, high: 3 } as const;

function toPlacement(task: AiQuickAddOutput["tasks"][number], today: ISODate, weekStartsOn: number): Placement {
  const date = validDate(task.date);
  switch (task.when) {
    case "today":
      return { kind: "today" };
    case "tomorrow":
      return { kind: "tomorrow" };
    case "date":
      if (!date) return { kind: "inbox" };
      if (date === today) return { kind: "today" };
      if (date === addDaysISO(today, 1)) return { kind: "tomorrow" };
      return { kind: "date", date };
    case "this_week":
      return { kind: "thisWeek" };
    case "next_week":
      return { kind: "nextWeek" };
    case "week_of": {
      if (!date) return { kind: "inbox" };
      const start = weekStartOf(date, weekStartsOn);
      if (start === weekStartOf(today, weekStartsOn)) return { kind: "thisWeek" };
      return { kind: "week", weekStart: start };
    }
    case "anytime":
      return { kind: "anytime" };
    case "someday":
      return { kind: "someday" };
    default:
      return { kind: "inbox" };
  }
}

/** Maps Claude's answer onto the user's projects/people and valid task input. Pure. */
export function toDrafts(
  output: AiQuickAddOutput,
  ctx: { today: ISODate; weekStartsOn: number; projects: { id: string; name: string }[]; people: { name: string }[] },
): AiDraft[] {
  const personNames = new Map(ctx.people.map((p) => [p.name.toLowerCase(), p.name]));
  return output.tasks
    .filter((task) => task.title.trim())
    .slice(0, 10)
    .map((task) => {
      const placement = toPlacement(task, ctx.today, ctx.weekStartsOn);
      const project = task.project?.trim() ? findProject(ctx.projects, task.project) : undefined;
      const projectName = project?.name ?? (task.project?.trim() || undefined);

      const seen = new Set<string>();
      const people = task.people
        .map((p) => ({ ...p, name: personNames.get(p.name.trim().toLowerCase()) ?? p.name.trim() }))
        .filter((p) => p.name && !seen.has(p.name.toLowerCase()) && seen.add(p.name.toLowerCase()))
        .slice(0, 20)
        .map((p) => ({
          name: p.name.slice(0, 120),
          role: p.role,
          ...(p.role === "waiting_on" && validDate(p.followUpDate) && { followUpDate: validDate(p.followUpDate)! }),
        }));

      const time = task.time && HHMM.test(task.time) ? task.time : null;
      const dueDate = validDate(task.dueDate);
      const estimate = task.estimateMinutes && task.estimateMinutes > 0 ? Math.min(task.estimateMinutes, 24 * 60) : null;
      const notes = task.notes?.trim();

      const input: AiDraft["input"] = {
        title: task.title.trim().slice(0, 500),
        placement,
        ...(notes && { notes: notes.slice(0, 20_000) }),
        // A start time only makes sense on a day.
        ...(time && ["today", "tomorrow", "date"].includes(placement.kind) && { scheduledTime: time }),
        ...(dueDate && { dueDate }),
        ...(estimate && { estimateMin: estimate }),
        ...(PRIORITY[task.priority] > 0 && { priority: PRIORITY[task.priority] }),
        ...(project ? { projectId: project.id } : projectName ? { projectName: projectName.slice(0, 120) } : {}),
        ...(people.length > 0 && { people }),
      };
      return { input, projectName, newProject: Boolean(projectName && !project) };
    });
}

/** Appended to the note for the evening recap: only what's still to do, undated => tomorrow. */
export const EVENING_HINT = `This note is the user's spoken recap of their day. Extract only things that are still
to do (skip what they finished or just describe). Anything without a clear date is for tomorrow.`;

/** Evening recap: drafts Claude left undated (inbox) land on tomorrow instead. Pure. */
export function eveningDrafts(drafts: AiDraft[]): AiDraft[] {
  return drafts.map((d) =>
    d.input.placement.kind === "inbox" ? { ...d, input: { ...d.input, placement: { kind: "tomorrow" } } } : d,
  );
}
