/**
 * Model choices. Nothing here names a specific model: the list comes from Anthropic's Models API
 * (with the user's own key), and a choice is either an exact model id or `newest:<line>`, which
 * always means the newest model of that line (haiku, sonnet, opus, …). Client-safe and pure.
 */

/** A model from the Models API that can run our requests (structured outputs + effort). */
export type AiModelInfo = {
  id: string;
  name: string;
  /** Model line from the API (`haiku`, `sonnet`, `opus`, …), null when it belongs to none. */
  line: string | null;
  createdAt: string;
  deprecated: boolean;
};

export type AiModelChoice = string;
export const NEWEST = "newest:";

/** Defaults per feature: cheap and fast for small helpers, stronger for summaries. */
export const DEFAULT_MODELS = {
  quickAdd: `${NEWEST}haiku`,
  meetings: `${NEWEST}opus`,
  tasks: `${NEWEST}haiku`,
  projects: `${NEWEST}sonnet`,
  chat: `${NEWEST}haiku`,
} as const satisfies Record<string, AiModelChoice>;

const CHOICE = /^(newest:[a-z][a-z0-9-]{0,30}|[a-z0-9][a-z0-9._:-]{0,99})$/;
export const isModelChoice = (value: string): value is AiModelChoice => CHOICE.test(value);

export const lineOf = (choice: AiModelChoice) => (choice.startsWith(NEWEST) ? choice.slice(NEWEST.length) : null);

/** The newest model of a line, preferring ones that aren't being retired. */
export function newestOfLine(models: AiModelInfo[], line: string): AiModelInfo | null {
  const of = models.filter((m) => m.line === line);
  const pool = of.some((m) => !m.deprecated) ? of.filter((m) => !m.deprecated) : of;
  return pool.reduce<AiModelInfo | null>((best, m) => (!best || m.createdAt > best.createdAt ? m : best), null);
}

/** Turns a choice into a model from the list; null when it isn't (or is no longer) offered. */
export function resolveModel(choice: AiModelChoice, models: AiModelInfo[]): AiModelInfo | null {
  const line = lineOf(choice);
  if (line) return newestOfLine(models, line);
  return models.find((m) => m.id === choice) ?? null;
}

/** Lines present in the list, cheapest first where known, then the rest in API order. */
export function modelLines(models: AiModelInfo[]): string[] {
  const order = ["haiku", "sonnet", "opus"];
  const lines = [...new Set(models.map((m) => m.line).filter((l): l is string => Boolean(l)))];
  const rank = (l: string) => (order.includes(l) ? order.indexOf(l) : order.length);
  return lines.sort((a, b) => rank(a) - rank(b));
}

/** Haiku has no server-side refusal fallback; other lines accept `fallbacks: "default"`. */
export function supportsFallbacks(line: string | null) {
  return line !== null && line !== "haiku";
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
  | "stopped"
  | "failed";

export type AiResult<T> = { ok: true; data: T } | { ok: false; error: AiErrorCode };

/**
 * A model's name as the app shows it: the line and version only, since the assistant is called Pebble.
 * Works for display names (`Claude Haiku 5.5` → `Haiku 5.5`) and ids (`claude-opus-4-1-20250805` → `Opus 4.1`).
 */
export function modelLabel(nameOrId: string): string {
  const name = nameOrId.trim();
  if (/\s/.test(name) || /[A-Z]/.test(name)) return name.replace(/^claude\s+/i, "");
  const id = name.replace(/^.*?claude-/i, "").replace(/@.*$/, "").replace(/-(latest|\d{8}|v\d+(:\d+)?)$/, "");
  const [line, ...version] = id.split("-");
  if (!line) return name;
  const words = version.filter((v) => !/^\d+$/.test(v));
  const numbers = version.filter((v) => /^\d+$/.test(v));
  return [line.charAt(0).toUpperCase() + line.slice(1), numbers.join("."), ...words].filter(Boolean).join(" ");
}
