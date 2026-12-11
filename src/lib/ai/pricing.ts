/**
 * Rough cost of a Claude request, for showing users what their own key is spending. List prices
 * in USD per million tokens (Anthropic first-party API, November 2026); keyed by the model id the
 * API reports, so a model not listed shows tokens only rather than a wrong price. Client-safe, pure.
 *
 * Update when Anthropic changes prices or ships a model: https://www.anthropic.com/pricing
 */

type Price = {
  input: number;
  output: number;
  /** Cache reads; defaults to a tenth of `input`. */
  cacheRead?: number;
};

export const PRICES_AS_OF = "2026-11";

const PRICES: Record<string, Price> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2 },
  "claude-mythos-5-2": { input: 8, output: 40, cacheRead: 0.2 },
  "claude-fable-5-1": { input: 10, output: 50 },
  "claude-mythos-5-1": { input: 10, output: 50 },
  "claude-fable-5": { input: 10, output: 50 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-opus-4-7": { input: 5, output: 25 },
  "claude-opus-4-6": { input: 5, output: 25 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-sonnet-4-6": { input: 3, output: 15 },
  // Up to 100K input tokens; chat requests stay far below that.
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-haiku-4-5": { input: 1, output: 5 },
};

/**
 * For models newer than this table (a "newest of" choice picks them up the day they ship): price
 * them like the newest listed model of the same line, and say so.
 */
const LINE_STAND_IN: Record<string, string> = {
  haiku: "claude-haiku-5-5",
  sonnet: "claude-sonnet-5-5",
  opus: "claude-opus-5-5",
  fable: "claude-fable-5-2",
  mythos: "claude-mythos-5-2",
};

/** Cache writes (5-minute cache) cost 1.25× input. */
const CACHE_WRITE = 1.25;

export type TokenUsage = { input: number; output: number; cacheRead: number; cacheWrite: number };

/** `claude-haiku-4-5-20251001`, `anthropic.claude-haiku-4-5-v1:0`, `claude-haiku-4-5@20251001` → `claude-haiku-4-5`. */
export function baseModelId(model: string) {
  return model
    .trim()
    .toLowerCase()
    .replace(/^.*?(claude-)/, "$1")
    .replace(/@.*$/, "")
    .replace(/-v\d+(:\d+)?$/, "")
    .replace(/-(latest|\d{8})$/, "");
}

/**
 * Prices for a model id. Spelling variants (dates, provider prefixes, `-latest`) match their base id,
 * and a longer id matches the longest listed id it starts with (`claude-opus-5-5-fast` → Opus 5.5).
 */
export function priceOf(model: string | null | undefined): Price | null {
  if (!model) return null;
  const base = baseModelId(model);
  if (PRICES[base]) return PRICES[base];
  const prefix = Object.keys(PRICES)
    .filter((id) => base.startsWith(`${id}-`))
    .sort((a, b) => b.length - a.length)[0];
  return prefix ? PRICES[prefix]! : null;
}

/**
 * The model whose list price applies: the model itself, or for an unlisted one the newest listed
 * model of its line (`line` from the Models API, else read from the id). Null when nothing fits.
 */
export function pricedAs(model: string | null | undefined, line?: string | null): { id: string; standIn: boolean } | null {
  if (!model) return null;
  if (priceOf(model)) return { id: model, standIn: false };
  const family = line ?? baseModelId(model).match(/^claude-([a-z]+)/)?.[1] ?? null;
  const standIn = family ? LINE_STAND_IN[family] : undefined;
  return standIn ? { id: standIn, standIn: true } : null;
}

/** Estimated USD for some usage, or null when no price applies. */
export function costOf(usage: TokenUsage, model: string | null | undefined, line?: string | null): number | null {
  const as = pricedAs(model, line);
  const p = as && priceOf(as.id);
  if (!p) return null;
  const read = p.cacheRead ?? p.input / 10;
  return (
    (usage.input * p.input + usage.cacheWrite * p.input * CACHE_WRITE + usage.cacheRead * read + usage.output * p.output) / 1e6
  );
}

/** `$0.0042`, `$0.03`, `$1.20`: small amounts keep two significant digits so they don't read as $0.00. */
export function formatCost(usd: number): string {
  if (usd === 0) return "$0";
  if (usd < 0.01) return `$${usd.toPrecision(2).replace(/0+$/, "")}`;
  if (usd < 1) return `$${usd.toFixed(3).replace(/0$/, "")}`;
  return `$${usd.toFixed(2)}`;
}
