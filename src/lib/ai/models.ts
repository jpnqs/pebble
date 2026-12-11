/** Claude models a user can pick per AI feature. Client-safe. Labels live in messages (settings.ai.models). */
export const AI_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;

export type AiModelId = (typeof AI_MODELS)[number];

export const DEFAULT_AI_MODEL: AiModelId = "claude-opus-5-5";

/** Models that accept server-side refusal fallbacks (Haiku has none). */
export function supportsFallbacks(model: AiModelId) {
  return model !== "claude-haiku-5-5";
}

export function isAiModel(value: string): value is AiModelId {
  return (AI_MODELS as readonly string[]).includes(value);
}

/** Why an AI request did not produce a result (shown to the user via messages `ai.errors`). */
export type AiErrorCode =
  | "no_key"
  | "disabled"
  | "invalid_key"
  | "rate_limited"
  | "overloaded"
  | "model_unavailable"
  | "refused"
  | "empty"
  | "failed";

export type AiResult<T> = { ok: true; data: T } | { ok: false; error: AiErrorCode };
