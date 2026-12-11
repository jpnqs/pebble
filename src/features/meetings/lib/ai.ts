/** Meeting AI: what Claude fills in for summaries and action items, and the prompts around it. Pure. */
import { z } from "zod/v4";

export const summarySchema = z.object({
  overview: z.string().describe("2-4 sentences: what the meeting was about and where things landed. In the notes' language."),
  decisions: z.array(z.string()).describe("Decisions that were made, one short line each. Empty if none."),
  openQuestions: z.array(z.string()).describe("Questions or risks left open, one short line each. Empty if none."),
});

export const actionItemsSchema = z.object({
  items: z
    .array(
      z.object({
        title: z.string().describe("The next step, short and concrete, imperative, in the notes' language."),
        owner: z
          .string()
          .nullable()
          .describe("Who will do it, spelled exactly as in the attendee/people list. Null when it is the note-taker (the user) or nobody is named."),
        dueDate: z.string().nullable().describe("YYYY-MM-DD if a deadline is stated or clearly implied, else null."),
        notes: z.string().nullable().describe("One line of context only if the title alone would be unclear later, else null."),
      }),
    )
    .describe("Concrete follow-ups from the meeting. Skip anything already done or already in the existing tasks."),
});

export type ActionItemSuggestion = { title: string; notes: string | null; owner: string | null; dueDate: string | null };

export const MEETING_SYSTEM = `You help a software architect with their meeting notes in a personal planner.
The notes are written by the user ("me") and may be terse, in any language, with Markdown, @mentions and
checkboxes. Work only from what the notes say; never invent decisions, owners or dates.
Write in the language of the notes.`;

export type MeetingAiContext = {
  title: string;
  date: string;
  today: string;
  project: string | null;
  attendees: string[];
  people: string[];
  notes: string;
  existingTasks?: string[];
};

export function meetingPrompt(task: "summary" | "actions", ctx: MeetingAiContext) {
  const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "(none)");
  const ask =
    task === "summary"
      ? "Summarize this meeting: a short overview, the decisions made, and what is still open."
      : `Extract the action items: things someone committed to or that clearly need doing next.
An item owned by someone else means the user is waiting on that person.
Resolve relative deadlines against the meeting date.`;
  return `${ask}

Meeting: ${ctx.title}
Date: ${ctx.date} (today is ${ctx.today})
Project: ${ctx.project ?? "(none)"}
Attendees:
${list(ctx.attendees)}
Other people the user knows:
${list(ctx.people)}
${ctx.existingTasks ? `Existing tasks from this meeting (don't repeat them):\n${list(ctx.existingTasks)}\n` : ""}
<notes>
${ctx.notes}
</notes>`;
}

/** Turns a structured summary into the Markdown stored on the meeting. */
export function summaryMarkdown(s: z.infer<typeof summarySchema>, labels: { decisions: string; open: string }) {
  const section = (title: string, items: string[]) =>
    items.length ? `\n\n**${title}**\n${items.map((i) => `- ${i.trim()}`).join("\n")}` : "";
  return `${s.overview.trim()}${section(labels.decisions, s.decisions)}${section(labels.open, s.openQuestions)}`;
}

/**
 * Short fingerprint of meeting notes (FNV-1a over the trimmed text), saved with a summary so the
 * page can tell when the notes have changed since. Not for security: only equality matters.
 */
export function notesFingerprint(notes: string) {
  let hash = 0x811c9dc5;
  const text = notes.trim();
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}
