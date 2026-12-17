import "server-only";

/**
 * Buddy chat: one message in, Claude's reply out (with the user's own key; model: Settings → "buddy
 * chat"), streamed to the client by `app/api/buddy/chat/route.ts`. Claude reads through tools inside
 * this one turn; it only suggests changes, which the client applies through `@/server/tasks/actions`
 * after the user confirms.
 */
import { z } from "zod";
import type { AiResult } from "@/lib/ai/models";
import { nowTimeIn, weekdayName } from "@/lib/dates";
import { chatWithTools } from "@/server/ai/claude";
import { getAiConfig } from "@/server/ai/config";
import type { UserContext } from "@/server/context";
import { CHAT_TOOLS, chatSystem, extractRefs, MESSAGE_CHARS, trimHistory, withTime, type BuddyReply, type ChatChange } from "./lib";
import type { Widget } from "./widgets/types";
import { resolveRefs, runChatTool } from "./server";

const turns = z
  .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(5000) }))
  .max(50);

export async function runBuddyTurn(
  ctx: UserContext,
  input: { history: unknown; message: unknown; shareMood?: boolean },
  live: { onText: (delta: string) => void; onTool: (name: string) => void; signal: AbortSignal },
): Promise<AiResult<BuddyReply>> {
  const parsedHistory = turns.safeParse(input.history);
  const text = typeof input.message === "string" ? input.message.trim() : "";
  if (!parsedHistory.success || !text || text.length > MESSAGE_CHARS) return { ok: false, error: "failed" };

  const ai = await getAiConfig(ctx.userId);
  if (!ai.apiKey) return { ok: false, error: "no_key" };

  let changes: ChatChange[] = [];
  const widgets: Widget[] = [];
  // Mood only travels to Claude when the user ticked it for this message.
  const shareMood = input.shareMood === true;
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
    ...live,
    runTool: (name, input) =>
      runChatTool(ctx, name, input, {
        onChanges: (proposed) => {
          changes = proposed;
        },
        onWidget: (w) => widgets.push(w),
        shown: () => widgets.length,
        shareMood,
      }),
  });
  if (!result.ok) return result;

  const refs = await resolveRefs(ctx, extractRefs(result.data.text));
  return {
    ok: true,
    data: { text: result.data.text, refs: Object.fromEntries(refs), changes, widgets, usage: result.data.usage, today: ctx.today },
  };
}
