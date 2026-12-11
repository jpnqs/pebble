/**
 * Project AI: one request turns the notes into a short summary plus decisions worth logging.
 * Schema, prompt and the pure clean-up of Claude's answer; no server imports.
 */
import { z } from "zod/v4";

export const projectSummarySchema = z.object({
  overview: z
    .string()
    .describe("3-5 sentences in the notes' language: the goal, where things stand, what's next or at risk."),
  decisions: z
    .array(
      z.object({
        title: z.string().describe("The decision as a short statement, at most ~80 characters."),
        context: z.string().describe("One or two sentences: why it came up or what was weighed. Empty if unknown."),
        decision: z.string().describe("What was chosen, in one sentence."),
        status: z.enum(["proposed", "accepted"]).describe("'accepted' only if the notes say it was decided."),
      }),
    )
    .describe("Decisions in the notes that aren't logged yet. Empty if none."),
});

export type DecisionSuggestion = z.infer<typeof projectSummarySchema>["decisions"][number];

export const PROJECT_SYSTEM = `You help someone keep a project tidy. From their project notes, write a short summary
and list decisions (made or proposed) that are worth logging. Only use what the notes say; skip decisions
that are already logged. Be brief and plain, in the language of the notes.`;

export function projectPrompt(ctx: { name: string; notes: string; logged: string[] }) {
  const logged = ctx.logged.length ? ctx.logged.map((d) => `- ${d.slice(0, 120)}`).join("\n") : "(none)";
  return `Project: ${ctx.name}
Already logged decisions:
${logged}

<notes>
${ctx.notes}
</notes>`;
}

/** Trims Claude's decisions, drops empty or already logged ones (by title), at most 10. Pure. */
export function toDecisionSuggestions(items: DecisionSuggestion[], logged: string[]): DecisionSuggestion[] {
  const seen = new Set(logged.map((t) => t.trim().toLowerCase()));
  return items
    .map((d) => ({
      title: d.title.trim().slice(0, 300),
      context: d.context.trim().slice(0, 2000),
      decision: d.decision.trim().slice(0, 2000),
      status: d.status,
    }))
    .filter((d) => d.title && !seen.has(d.title.toLowerCase()) && seen.add(d.title.toLowerCase()))
    .slice(0, 10);
}
