"use server";

import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { people, projectPhases, projects } from "@/db/schema";
import type { AiResult } from "@/lib/ai/models";
import { askClaude } from "@/server/ai/claude";
import { getAiConfig } from "@/server/ai/config";
import { connectedPeople } from "@/server/connections/queries";
import { getUserContext } from "@/server/context";
import {
  aiQuickAddSchema,
  EVENING_HINT,
  eveningDrafts,
  QUICK_ADD_SYSTEM,
  quickAddPrompt,
  toDrafts,
  type AiDraft,
} from "./ai-draft";

export type QuickAddOption = { id: string; name: string };
export type QuickAddPhase = QuickAddOption & { projectId: string };
/** A person; `connection` is set when they're a connected Pebble user (then `@name` sends the task). */
export type QuickAddPerson = QuickAddOption & { connection?: { id: string; canSend: boolean } };

export type QuickAddOptionsData = {
  /** The user's "today" and week start, so the client parser agrees with the server. */
  today: string;
  weekStartsOn: number;
  projects: QuickAddOption[];
  /** Phases of those projects, for `#project-phase`. */
  phases: QuickAddPhase[];
  people: QuickAddPerson[];
  /** AI interpretation is available (the user saved a key and kept it switched on). */
  ai: boolean;
};

/** Read-only: autocomplete data for quick add (open projects + people of the signed-in user, and who's connected). */
export async function listQuickAddOptions(): Promise<QuickAddOptionsData> {
  const ctx = await getUserContext();
  const [projectRows, phaseRows, peopleRows, ai, connected] = await Promise.all([
    db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(and(eq(projects.userId, ctx.userId), ne(projects.status, "done")))
      .orderBy(asc(projects.rank)),
    db
      .select({ id: projectPhases.id, projectId: projectPhases.projectId, name: projectPhases.name })
      .from(projectPhases)
      .innerJoin(projects, eq(projects.id, projectPhases.projectId))
      .where(and(eq(projectPhases.userId, ctx.userId), ne(projects.status, "done")))
      .orderBy(asc(projectPhases.startDate), asc(projectPhases.position)),
    db
      .select({ id: people.id, name: people.name })
      .from(people)
      .where(eq(people.userId, ctx.userId))
      .orderBy(asc(people.name)),
    getAiConfig(ctx.userId),
    connectedPeople(ctx.userId),
  ]);
  const connectionOf = new Map(
    connected.filter((c) => c.personId).map((c) => [c.personId!, { id: c.connectionId, canSend: c.delivery !== null }]),
  );
  return {
    today: ctx.today,
    weekStartsOn: ctx.weekStartsOn,
    projects: projectRows,
    phases: phaseRows,
    people: peopleRows.map((p) => {
      const connection = connectionOf.get(p.id);
      return connection ? { ...p, connection } : p;
    }),
    ai: Boolean(ai.apiKey && ai.quickAddEnabled),
  };
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Asks Claude (with the user's own key) to turn free text into task drafts. Creates nothing. */
export async function interpretQuickAdd(
  text: string,
  /** "evening": a recap of the day; only open things, undated ones go to tomorrow. */
  mode: "note" | "evening" = "note",
): Promise<AiResult<AiDraft[]>> {
  const evening = mode === "evening";
  const note = text.trim().slice(0, 4000);
  if (!note) return { ok: false, error: "empty" };
  const ctx = await getUserContext();
  const ai = await getAiConfig(ctx.userId);
  if (!ai.apiKey) return { ok: false, error: "no_key" };
  if (!ai.quickAddEnabled && !evening) return { ok: false, error: "disabled" };
  const options = await listQuickAddOptions();

  const result = await askClaude({
    apiKey: ai.apiKey,
    model: ai.quickAddModel,
    effort: "low",
    maxTokens: 8000,
    system: evening ? `${QUICK_ADD_SYSTEM}\n\n${EVENING_HINT}` : QUICK_ADD_SYSTEM,
    prompt: quickAddPrompt(note, {
      today: ctx.today,
      weekday: WEEKDAYS[new Date(`${ctx.today}T12:00:00Z`).getUTCDay()]!,
      weekStartsOn: ctx.weekStartsOn,
      timezone: ctx.settings.timezone,
      projects: options.projects.map((p) => p.name),
      people: options.people.map((p) => p.name),
    }),
    schema: aiQuickAddSchema,
  });
  if (!result.ok) return result;
  const mapped = toDrafts(result.data, options);
  const drafts = evening ? eveningDrafts(mapped) : mapped;
  return drafts.length ? { ok: true, data: drafts } : { ok: false, error: "empty" };
}
