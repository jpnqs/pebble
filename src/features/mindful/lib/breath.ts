/**
 * Breathing patterns and session timing. Pure: unit-tested in breath.test.ts.
 *
 * A pattern is four phase lengths in seconds: breathe in, hold, breathe out, hold. A zero-length
 * phase is skipped. Sessions always end after a whole number of cycles, so they never stop mid-breath.
 */

export type BreathPhase = "in" | "holdIn" | "out" | "holdOut";
export const PHASES: readonly BreathPhase[] = ["in", "holdIn", "out", "holdOut"];

/** Seconds per phase, in the order of PHASES. */
export type BreathPattern = readonly [number, number, number, number];

export const BREATH_PATTERNS = {
  /** A longer out-breath: the gentle default. */
  calm: [4, 0, 6, 0],
  box: [4, 4, 4, 4],
  /** 4-7-8. */
  relax: [4, 7, 8, 0],
} as const satisfies Record<string, BreathPattern>;

export type BreathPatternId = keyof typeof BREATH_PATTERNS;
export const BREATH_PATTERN_IDS = Object.keys(BREATH_PATTERNS) as BreathPatternId[];

export const BREATH_MINUTES = [1, 2, 3] as const;
export type BreathMinutes = (typeof BREATH_MINUTES)[number];

export type BreathPrefs = { pattern: BreathPatternId; minutes: BreathMinutes };
export const DEFAULT_BREATH: BreathPrefs = { pattern: "calm", minutes: 1 };

export function isBreathPattern(value: unknown): value is BreathPatternId {
  return typeof value === "string" && value in BREATH_PATTERNS;
}

export function isBreathMinutes(value: unknown): value is BreathMinutes {
  return (BREATH_MINUTES as readonly unknown[]).includes(value);
}

/** Saved preferences (any shape) → valid preferences, falling back field by field. */
export function parseBreathPrefs(raw: unknown): BreathPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    pattern: isBreathPattern(r.pattern) ? r.pattern : DEFAULT_BREATH.pattern,
    minutes: isBreathMinutes(r.minutes) ? r.minutes : DEFAULT_BREATH.minutes,
  };
}

export function cycleMs(pattern: BreathPattern) {
  return pattern.reduce((sum, s) => sum + s, 0) * 1000;
}

/** Whole cycles that fit the wanted minutes (rounded, at least one). */
export function sessionCycles(pattern: BreathPattern, minutes: number) {
  return Math.max(1, Math.round((minutes * 60_000) / cycleMs(pattern)));
}

export function sessionMs(pattern: BreathPattern, minutes: number) {
  return sessionCycles(pattern, minutes) * cycleMs(pattern);
}

export type PhaseAt = {
  phase: BreathPhase;
  /** Zero-based cycle number. */
  cycle: number;
  /** Time left in this phase. */
  remainingMs: number;
  /** Length of this phase. */
  phaseMs: number;
};

/** Where in the pattern `elapsedMs` falls. Zero-length phases never come up. */
export function phaseAt(pattern: BreathPattern, elapsedMs: number): PhaseAt {
  const total = cycleMs(pattern);
  const t = Math.max(0, elapsedMs);
  const cycle = Math.floor(t / total);
  let within = t - cycle * total;
  for (let i = 0; i < PHASES.length; i++) {
    const phaseMs = pattern[i]! * 1000;
    if (phaseMs === 0) continue;
    if (within < phaseMs) return { phase: PHASES[i]!, cycle, remainingMs: phaseMs - within, phaseMs };
    within -= phaseMs;
  }
  // Unreachable for a pattern with any length; keeps the type total.
  return { phase: "in", cycle: cycle + 1, remainingMs: pattern[0] * 1000, phaseMs: pattern[0] * 1000 };
}

/** How full the lungs are at the end of a phase: drives the circle's size. */
export function lungsAfter(phase: BreathPhase): "full" | "empty" {
  return phase === "in" || phase === "holdIn" ? "full" : "empty";
}
