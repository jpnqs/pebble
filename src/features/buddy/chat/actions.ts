"use server";

/**
 * Buddy chat: one message in, Claude's reply out (with the user's own key; model: Settings → "buddy
 * chat"). Claude reads through tools inside this one request; it only suggests changes, which the
 * client applies through `@/server/tasks/actions` after the user confirms.
 */
import { z } from "zod";
import type { AiResult } from "@/lib/ai/models";
import { nowTimeIn, weekdayName } from "@/lib/dates";
import { chatWithTools, type ChatUsage } from "@/server/ai/claude";
import { getAiConfig } from "@/server/ai/config";
import { getUserContext } from "@/server/context";
import { CHAT_TOOLS, chatSystem, extractRefs, MESSAGE_CHARS, trimHistory, withTime, type ChatChange, type ChatRef } from "./lib";
import { resolveRefs, runChatTool } from "./server";

const turns = z
  .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(5000) }))
  .max(50);

export type BuddyReply = {
  text: string;
  /** What `[[id]]` mentions in the text point to, keyed by short id. */
  refs: Record<string, ChatRef>;
  changes: ChatChange[];
  usage: ChatUsage;
  /** The user's today, for showing dates on the change card. */
  today: string;
};

export async function sendBuddyMessage(
  history: { role: "user" | "assistant"; text: string }[],
  message: string,
): Promise<AiResult<BuddyReply>> {
  const parsedHistory = turns.safeParse(history);
  const text = typeof message === "string" ? message.trim() : "";
  if (!parsedHistory.success || !text || text.length > MESSAGE_CHARS) return { ok: false, error: "failed" };

  const ctx = await getUserContext();
  const ai = await getAiConfig(ctx.userId);
  if (!ai.apiKey) return { ok: false, error: "no_key" };

  let changes: ChatChange[] = [];
  const result = await chatWithTools({
    apiKey: ai.apiKey,
    model: ai.chatModel,
    effort: "low",
    // Room for a short reply or a handful of proposed tasks, plus a little thinking.
    maxTokens: 1500,
    maxCalls: 4,
    system: chatSystem({ today: ctx.today, weekday: weekdayName(ctx.today), weekStartsOn: ctx.weekStartsOn }),
    history: trimHistory(parsedHistory.data, withTime(text, nowTimeIn(ctx.settings.timezone))),
    tools: CHAT_TOOLS,
    runTool: (name, input) =>
      runChatTool(ctx, name, input, (proposed) => {
        changes = proposed;
      }),
  });
  if (!result.ok) return result;

  const refs = await resolveRefs(ctx, extractRefs(result.data.text));
  return {
    ok: true,
    data: { text: result.data.text, refs: Object.fromEntries(refs), changes, usage: result.data.usage, today: ctx.today },
  };
}
