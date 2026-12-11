/** What the buddy is doing, from what the user is doing. Pure (tested). */
export type Mood = "thinking" | "talking" | "working" | "resting" | "sleeping";

export const WORKING_FOR_MS = 25_000;
export const SLEEP_AFTER_MS = 5 * 60_000;
export const LATE_SLEEP_AFTER_MS = 45_000;

export function moodOf(s: {
  thinking: number;
  listening: number;
  focus: boolean;
  /** Time since the last key press, click or tap. */
  idleMs: number;
  /** Local hour 0–23. */
  hour: number;
}): Mood {
  if (s.listening > 0) return "talking";
  if (s.thinking > 0) return "thinking";
  if (s.idleMs < WORKING_FOR_MS) return "working";
  const late = s.hour >= 23 || s.hour < 6;
  if (s.idleMs >= SLEEP_AFTER_MS || (late && s.idleMs >= LATE_SLEEP_AFTER_MS)) return "sleeping";
  // Focus mode means heads-down: keep working through short pauses.
  if (s.focus && s.idleMs < SLEEP_AFTER_MS) return "working";
  return "resting";
}
