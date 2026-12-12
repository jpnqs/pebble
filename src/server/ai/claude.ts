import "server-only";
/**
 * The only place that talks to the Anthropic API. Each call uses the signed-in user's own key.
 * Structured outputs (Zod) give typed results; server-side fallbacks ("default") rescue policy
 * declines on models that support them and are a no-op elsewhere.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod/v4";
import { createHash } from "node:crypto";
import {
  lineOf,
  modelLabel,
  resolveModel,
  supportsFallbacks,
  type AiErrorCode,
  type AiModelChoice,
  type AiModelInfo,
  type AiResult,
} from "@/lib/ai/models";

type Effort = "low" | "medium" | "high";

function client(apiKey: string) {
  return new Anthropic({ apiKey, timeout: 90_000, maxRetries: 2 });
}

function errorCode(error: unknown): AiErrorCode {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return "invalid_key";
  }
  if (error instanceof Anthropic.APIUserAbortError) return "stopped";
  if (error instanceof Anthropic.RateLimitError) return "rate_limited";
  if (error instanceof Anthropic.NotFoundError) return "model_unavailable";
  if (error instanceof Anthropic.InternalServerError) return "overloaded";
  if (error instanceof Anthropic.APIError) console.error("Claude API error", error.status, error.message);
  else console.error("Claude request failed", error);
  return "failed";
}

// ── Models (from the Models API; listing spends no tokens) ──────────────────

const MODELS_TTL_MS = 6 * 60 * 60 * 1000;
const modelCache = new Map<string, { at: number; models: AiModelInfo[] }>();
const cacheKey = (apiKey: string) => createHash("sha256").update(apiKey).digest("base64url");

/**
 * Models this key can use for our requests (not retired, with structured outputs and effort),
 * cached per key for a few hours so new releases show up without a deploy.
 */
export async function listModels(apiKey: string): Promise<AiResult<AiModelInfo[]>> {
  const key = cacheKey(apiKey);
  const cached = modelCache.get(key);
  if (cached && Date.now() - cached.at < MODELS_TTL_MS) return { ok: true, data: cached.models };
  try {
    const models: AiModelInfo[] = [];
    for await (const m of client(apiKey).models.list({ limit: 100 })) {
      const caps = m.capabilities;
      if (m.lifecycle === "retired" || !caps?.structured_outputs.supported || !caps.effort.low.supported) continue;
      models.push({
        id: m.id,
        // Shown as "Haiku 5.5": the app calls the assistant Pebble, never Claude.
        name: modelLabel(m.display_name),
        line: m.line ?? null,
        createdAt: m.created_at,
        deprecated: m.lifecycle === "deprecated",
      });
    }
    models.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (modelCache.size > 500) modelCache.clear();
    modelCache.set(key, { at: Date.now(), models });
    return { ok: true, data: models };
  } catch (error) {
    return { ok: false, error: errorCode(error) };
  }
}

/** The concrete model for a choice (`newest:<line>` or an exact id). */
async function pickModel(apiKey: string, choice: AiModelChoice): Promise<AiResult<{ id: string; line: string | null }>> {
  const list = await listModels(apiKey);
  if (!list.ok) {
    // Can't list right now: an exact id may still work; a "newest" choice can't be resolved.
    return lineOf(choice) ? list : { ok: true, data: { id: choice, line: null } };
  }
  const model = resolveModel(choice, list.data);
  return model ? { ok: true, data: { id: model.id, line: model.line } } : { ok: false, error: "model_unavailable" };
}

/** One structured request: system + user text in, a value matching `schema` out. */
export async function askClaude<S extends z.ZodType>(opts: {
  apiKey: string;
  /** A choice from the user's settings: `newest:<line>` or an exact model id. */
  model: AiModelChoice;
  effort: Effort;
  system: string;
  prompt: string;
  schema: S;
  maxTokens?: number;
}): Promise<AiResult<z.infer<S>>> {
  const model = await pickModel(opts.apiKey, opts.model);
  if (!model.ok) return model;
  try {
    const response = await client(opts.apiKey).beta.messages.parse({
      model: model.data.id,
      max_tokens: opts.maxTokens ?? 16000,
      ...(supportsFallbacks(model.data.line) && { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
      output_config: { effort: opts.effort, format: betaZodOutputFormat(opts.schema) },
    });
    if (response.stop_reason === "refusal") return { ok: false, error: "refused" };
    if (response.parsed_output == null) return { ok: false, error: "empty" };
    return { ok: true, data: response.parsed_output as z.infer<S> };
  } catch (error) {
    return { ok: false, error: errorCode(error) };
  }
}

// ── Conversations with tools (buddy chat) ───────────────────────────────────

export type ChatTool = {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
};
export type ChatTurn = { role: "user" | "assistant"; text: string };
/** What a tool hands back. `stop` ends the turn without asking Claude again (saves a request). */
export type ToolOutcome = { content: string; isError?: boolean; stop?: boolean };
export type ChatUsage = {
  calls: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** The model that answered (a fallback may differ from the one asked for), for pricing. */
  model: string;
  /** Its line from the Models API (haiku, sonnet, …), to estimate models newer than the price list. */
  line: string | null;
};

/**
 * A conversation turn where Claude may call tools. Tool calls and results stay inside this one
 * turn: the caller keeps only plain text between turns, so earlier tool output is never paid for
 * again. Every request reuses the cached prefix (tools, system, history) from the one before.
 */
export async function chatWithTools(opts: {
  apiKey: string;
  model: AiModelChoice;
  effort: Effort;
  system: string;
  /** Plain text turns, oldest first, ending with the user's message. */
  history: ChatTurn[];
  tools: ChatTool[];
  runTool: (name: string, input: unknown) => Promise<ToolOutcome>;
  /** Per request (thinking included). */
  maxTokens: number;
  /** Most requests per turn; the last one may not call tools, so it has to answer. */
  maxCalls: number;
  /** Claude's text as it's written (a blank line separates text from different requests). */
  onText?: (delta: string) => void;
  /** Claude started calling a tool (before its input is complete). */
  onTool?: (name: string) => void;
  /** Aborting cancels the request at Anthropic, so a stopped reply stops costing tokens. */
  signal?: AbortSignal;
}): Promise<AiResult<{ text: string; stopped: boolean; usage: ChatUsage }>> {
  const model = await pickModel(opts.apiKey, opts.model);
  if (!model.ok) return model;
  const api = client(opts.apiKey);
  const usage: ChatUsage = { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, model: model.data.id, line: model.data.line };
  const messages: Anthropic.Beta.BetaMessageParam[] = opts.history.map((t) => ({ role: t.role, content: t.text }));
  const said: string[] = [];
  try {
    for (let call = 1; call <= opts.maxCalls; call++) {
      const last = call === opts.maxCalls;
      const stream = api.beta.messages.stream(
        {
          model: model.data.id,
          max_tokens: opts.maxTokens,
          ...(supportsFallbacks(model.data.line) && { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
          // Automatic caching: the breakpoint follows the end of the conversation, so the next
          // request in this turn (and the next turn, within a few minutes) reads the prefix cheaply.
          cache_control: { type: "ephemeral" },
          system: opts.system,
          tools: opts.tools,
          ...(last && { tool_choice: { type: "none" as const } }),
          messages,
          output_config: { effort: opts.effort },
        },
        { signal: opts.signal },
      );
      let started = false;
      stream.on("text", (delta) => {
        if (!started && said.length > 0) opts.onText?.("\n\n");
        started = true;
        opts.onText?.(delta);
      });
      stream.on("streamEvent", (event) => {
        if (event.type === "content_block_start" && event.content_block.type === "tool_use") opts.onTool?.(event.content_block.name);
      });
      const response = await stream.finalMessage();
      usage.calls++;
      if (response.model && response.model !== usage.model) {
        // A fallback answered: its line is unknown here, so pricing reads it from the id.
        usage.model = response.model;
        usage.line = null;
      }
      usage.input += response.usage.input_tokens;
      usage.output += response.usage.output_tokens;
      usage.cacheRead += response.usage.cache_read_input_tokens ?? 0;
      usage.cacheWrite += response.usage.cache_creation_input_tokens ?? 0;
      if (response.stop_reason === "refusal") return { ok: false, error: "refused" };

      for (const block of response.content) if (block.type === "text" && block.text.trim()) said.push(block.text.trim());
      const calls = response.content.filter((b) => b.type === "tool_use");
      if (response.stop_reason !== "tool_use" || calls.length === 0) {
        const text = said.join("\n\n");
        return text ? { ok: true, data: { text, stopped: false, usage } } : { ok: false, error: "empty" };
      }

      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const block of calls) {
        const outcome = await opts.runTool(block.name, block.input);
        if (outcome.stop) return { ok: true, data: { text: [...said, outcome.content].join("\n\n"), stopped: true, usage } };
        results.push({ type: "tool_result", tool_use_id: block.id, content: outcome.content, is_error: outcome.isError });
      }
      // The assistant turn goes back unchanged (thinking blocks included), then the results.
      messages.push({ role: "assistant", content: response.content }, { role: "user", content: results });
    }
    return { ok: false, error: "empty" };
  } catch (error) {
    return { ok: false, error: errorCode(error) };
  }
}

/** Checks a key without spending tokens (lists one model). */
export async function checkApiKey(apiKey: string): Promise<{ ok: true } | { ok: false; error: AiErrorCode }> {
  try {
    await client(apiKey).models.list({ limit: 1 });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorCode(error) };
  }
}
