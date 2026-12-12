/** Tricks Pebble can learn by practising a gesture; each gets showier with practice. Pure (tested). */
import type { Gesture } from "./gestures";

export const TRICKS = [
  { id: "spin", gesture: "circle", level: 1 },
  { id: "jump", gesture: "up", level: 3 },
  { id: "wave", gesture: "wiggle", level: 6 },
  { id: "bow", gesture: "down", level: 9 },
] as const satisfies readonly { id: string; gesture: Gesture; level: number }[];

export type TrickId = (typeof TRICKS)[number]["id"];

/** Practice needed for trick levels 2 and 3. */
export const TRICK_STEPS = [10, 30] as const;

/** 0 = never done, then 1–3. */
export function trickLevel(reps: number) {
  if (reps <= 0) return 0;
  if (reps < TRICK_STEPS[0]) return 1;
  if (reps < TRICK_STEPS[1]) return 2;
  return 3;
}

/** The trick a gesture asks for, if Pebble is old enough to know it. */
export function trickFor(gesture: Gesture, pebbleLevel: number): TrickId | null {
  const trick = TRICKS.find((t) => t.gesture === gesture);
  return trick && pebbleLevel >= trick.level ? trick.id : null;
}
