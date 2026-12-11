import "server-only";
/**
 * The only place that talks to the Anthropic API. Each call uses the signed-in user's own key.
 * Structured outputs (Zod) give typed results; server-side fallbacks ("default") rescue policy
 * declines on models that support them and are a no-op elsewhere.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod/v4";
import { supportsFallbacks, type AiErrorCode, type AiModelId, type AiResult } from "@/lib/ai/models";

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

/** One structured request: system + user text in, a value matching `schema` out. */
export async function askClaude<S extends z.ZodType>(opts: {
  apiKey: string;
  model: AiModelId;
  effort: Effort;
  system: string;
  prompt: string;
  schema: S;
  maxTokens?: number;
}): Promise<AiResult<z.infer<S>>> {
  try {
    const response = await client(opts.apiKey).beta.messages.parse({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 16000,
      ...(supportsFallbacks(opts.model) && { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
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
