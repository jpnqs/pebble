import { runBuddyTurn } from "@/features/buddy/chat/turn";
import { getSession } from "@/lib/session";
import { getUserContext } from "@/server/context";

/**
 * Buddy chat, streamed: newline-delimited JSON events (`ChatEvent` in `features/buddy/chat/lib.ts`):
 * text as Claude writes it, which tool it's using, then the finished reply or an error. Closing the
 * request (the user pressed stop, or left) cancels the request at Anthropic.
 */
export async function POST(request: Request) {
  if (!(await getSession())) return new Response(null, { status: 401 });
  const ctx = await getUserContext();
  const body = (await request.json().catch(() => null)) as { history?: unknown; message?: unknown; shareMood?: unknown } | null;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The client went away; the abort signal stops the turn.
        }
      };
      const result = await runBuddyTurn(
        ctx,
        { history: body?.history, message: body?.message, shareMood: body?.shareMood === true },
        { onText: (d) => send({ t: "text", d }), onTool: (name) => send({ t: "tool", name }), signal: request.signal },
      );
      send(result.ok ? { t: "done", reply: result.data } : { t: "error", error: result.error });
      try {
        controller.close();
      } catch {}
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
