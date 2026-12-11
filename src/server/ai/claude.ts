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
        name: m.display_name,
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

/** Checks a key without spending tokens (lists one model). */
export async function checkApiKey(apiKey: string): Promise<{ ok: true } | { ok: false; error: AiErrorCode }> {
  try {
    await client(apiKey).models.list({ limit: 1 });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorCode(error) };
  }
}
