/**
 * "G then a letter" goes to a place (G T Today, G A All tasks, …), but most of those letters are
 * also list keys (T moves the selected task to today, A opens its people). Lists ask
 * `followsGoKey(e)` and stay out of the way when the key finishes a go-to sequence.
 */

/** Same window as `useHotkeys` sequences. */
export const GO_SEQUENCE_MS = 1000;

export type KeyPress = { key: string; at: number };

/** Whether a key pressed at `now` is the second half of a sequence that started with `key` (`prev`). */
export function isSequence(prev: KeyPress | null, key: string, now: number): boolean {
  return prev !== null && prev.key === key && now - prev.at >= 0 && now - prev.at < GO_SEQUENCE_MS;
}

/** Whether a key pressed at `now` is the second half of a "g …" sequence that started with `prev`. */
export function isGoSequence(prev: KeyPress | null, now: number): boolean {
  return isSequence(prev, "g", now);
}

let previous: KeyPress | null = null;
let current: KeyPress | null = null;
let installed = false;

function track(e: KeyboardEvent) {
  if (e.repeat) return;
  const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
  previous = current;
  current = { key: plain ? e.key.toLowerCase() : "", at: e.timeStamp };
}

/** Remembers the last two key presses (capture phase, so it runs before any shortcut handler). */
export function trackKeys() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("keydown", track, true);
}

/** True when `e` completes a "g …" go-to shortcut. */
export function followsGoKey(e: KeyboardEvent): boolean {
  return isGoSequence(previous, e.timeStamp);
}

/** True when `e` was pressed right after a plain `key` (e.g. "d" then "5": move to a weekday). */
export function followsKey(e: KeyboardEvent, key: string): boolean {
  return isSequence(previous, key, e.timeStamp);
}
