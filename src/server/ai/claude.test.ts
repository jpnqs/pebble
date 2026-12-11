import { beforeEach, describe, expect, it, vi } from "vitest";

// A scripted stand-in for the Anthropic SDK: no network, no tokens.
const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {}
  class Anthropic {
    static APIError = APIError;
    static AuthenticationError = class extends APIError {};
    static PermissionDeniedError = class extends APIError {};
    static RateLimitError = class extends APIError {};
    static NotFoundError = class extends APIError {};
    static InternalServerError = class extends APIError {};
    // messages.stream(): replays the scripted message as stream events, then resolves it.
    beta = {
      messages: {
        stream: (body: unknown, options: unknown) => {
          const handlers: Record<string, (...args: unknown[]) => void> = {};
          const message = create(body, options);
          return {
            on(event: string, handler: (...args: unknown[]) => void) {
              handlers[event] = handler;
              return this;
            },
            async finalMessage() {
              const m = await message;
              for (const block of m.content ?? []) {
                if (block.type === "text") handlers.text?.(block.text, block.text);
                if (block.type === "tool_use") handlers.streamEvent?.({ type: "content_block_start", content_block: block });
              }
              return m;
            },
          };
        },
      },
    };
    models = {
      list: () =>
        (async function* () {
          yield {
            id: "claude-test",
            display_name: "Test",
            line: "haiku",
            created_at: "2026-01-01",
            lifecycle: "active",
            capabilities: { structured_outputs: { supported: true }, effort: { low: { supported: true } } },
          };
        })(),
    };
  }
  return { default: Anthropic };
});

const { chatWithTools } = await import("./claude");

const usage = (input: number, output: number, cacheRead = 0) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: cacheRead,
  cache_creation_input_tokens: 0,
});
const toolUse = (name: string, input: unknown, text?: string) => ({
  stop_reason: "tool_use",
  usage: usage(100, 20),
  content: [...(text ? [{ type: "text", text }] : []), { type: "tool_use", id: `call-${name}`, name, input }],
});
const answer = (text: string) => ({ stop_reason: "end_turn", usage: usage(30, 15, 90), content: [{ type: "text", text }] });

const base = {
  apiKey: "test-key",
  model: "newest:haiku",
  effort: "low" as const,
  system: "sys",
  history: [{ role: "user" as const, text: "What's today?" }],
  tools: [{ name: "tasks", description: "List tasks.", input_schema: { type: "object" as const, properties: {} } }],
  maxTokens: 500,
};

beforeEach(() => create.mockReset());

describe("chatWithTools", () => {
  it("runs tools inside the turn and returns only the answer", async () => {
    create.mockResolvedValueOnce(toolUse("tasks", { view: "today" })).mockResolvedValueOnce(answer("Two things today."));
    const runTool = vi.fn().mockResolvedValue({ content: "abcd1234 · Review PR · today" });

    const result = await chatWithTools({ ...base, maxCalls: 4, runTool });

    expect(result).toEqual({
      ok: true,
      data: { text: "Two things today.", stopped: false, usage: { calls: 2, input: 130, output: 35, cacheRead: 90, cacheWrite: 0, model: "claude-test", line: "haiku" } },
    });
    expect(runTool).toHaveBeenCalledWith("tasks", { view: "today" });
    const [first, second] = create.mock.calls.map((c) => c[0]);
    expect(first).toMatchObject({ model: "claude-test", cache_control: { type: "ephemeral" }, output_config: { effort: "low" } });
    expect(first.tool_choice).toBeUndefined();
    // The assistant turn goes back unchanged, followed by the tool result.
    expect(second.messages.slice(1)).toEqual([
      { role: "assistant", content: toolUse("tasks", { view: "today" }).content },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call-tasks", content: "abcd1234 · Review PR · today", is_error: undefined }] },
    ]);
  });

  it("ends the turn without another request when a tool says stop", async () => {
    create.mockResolvedValueOnce(toolUse("propose", { message: "Here you go." }, "Let me suggest that."));
    const result = await chatWithTools({
      ...base,
      maxCalls: 4,
      runTool: async () => ({ content: "Here you go.", stop: true }),
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: true, data: { text: "Let me suggest that.\n\nHere you go.", stopped: true } });
  });

  it("makes the last allowed request answer instead of calling tools", async () => {
    create.mockResolvedValueOnce(toolUse("tasks", {})).mockResolvedValueOnce(answer("Done looking."));
    await chatWithTools({ ...base, maxCalls: 2, runTool: async () => ({ content: "None." }) });
    expect(create.mock.calls[1]![0].tool_choice).toEqual({ type: "none" });
  });

  it("streams text and tool starts as they happen", async () => {
    create
      .mockResolvedValueOnce(toolUse("tasks", {}, "Let me look."))
      .mockResolvedValueOnce(answer("Two things today."));
    const events: string[] = [];
    const controller = new AbortController();
    await chatWithTools({
      ...base,
      maxCalls: 4,
      runTool: async () => ({ content: "None." }),
      onText: (d) => events.push(`text:${d}`),
      onTool: (n) => events.push(`tool:${n}`),
      signal: controller.signal,
    });
    expect(events).toEqual(["text:Let me look.", "tool:tasks", "text:\n\n", "text:Two things today."]);
    // The signal reaches the SDK, so stopping cancels the request.
    expect(create.mock.calls[0]![1]).toEqual({ signal: controller.signal });
  });

  it("reports refusals and empty answers", async () => {
    create.mockResolvedValueOnce({ stop_reason: "refusal", usage: usage(10, 0), content: [] });
    expect(await chatWithTools({ ...base, maxCalls: 2, runTool: vi.fn() })).toEqual({ ok: false, error: "refused" });
    create.mockResolvedValueOnce({ stop_reason: "end_turn", usage: usage(10, 0), content: [] });
    expect(await chatWithTools({ ...base, maxCalls: 2, runTool: vi.fn() })).toEqual({ ok: false, error: "empty" });
  });
});
