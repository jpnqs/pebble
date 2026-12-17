import type { AiResult } from "@/lib/ai/models";
import { takeEvents, type BuddyReply } from "./lib";

/**
 * Sends one chat message and reads the reply as it streams (see `app/api/buddy/chat/route.ts`).
 * Aborting the signal stops the turn, including the request at Anthropic.
 */
export async function streamBuddyMessage(
  history: { role: "user" | "assistant"; text: string }[],
  message: string,
  /** Mood is health data: only true when the user ticked it for this message. */
  shareMood: boolean,
  live: { onText: (delta: string) => void; onTool: (name: string) => void; signal: AbortSignal },
): Promise<AiResult<BuddyReply>> {
  try {
    const response = await fetch("/api/buddy/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ history, message, shareMood }),
      signal: live.signal,
    });
    if (!response.ok || !response.body) return { ok: false, error: "failed" };
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const { events, rest } = takeEvents(buffer + value);
      buffer = rest;
      for (const event of events) {
        if (event.t === "text") live.onText(event.d);
        else if (event.t === "tool") live.onTool(event.name);
        else if (event.t === "done") return { ok: true, data: event.reply };
        else return { ok: false, error: event.error };
      }
    }
    return { ok: false, error: live.signal.aborted ? "stopped" : "failed" };
  } catch {
    return { ok: false, error: live.signal.aborted ? "stopped" : "failed" };
  }
}
