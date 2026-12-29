"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

/**
 * Key combo syntax:
 * - single key: `"q"`, `"?"`, `"+"`, `"escape"`
 * - modifiers joined with `+`: `"mod+k"` (`mod` = ⌘ on macOS, Ctrl elsewhere), `"shift+enter"`
 * - sequences separated by a space: `"g t"` (press g, then t within 1s)
 */
export type Hotkey = {
  keys: string;
  handler: (e: KeyboardEvent) => void;
  /** Also fire while focus is in an input/textarea/contenteditable. Default false. */
  allowInInput?: boolean;
};

const SEQUENCE_TIMEOUT_MS = 1000;

export function isMac() {
  return typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.userAgent);
}

/** Hydration-safe "is this a Mac?" (false on the server). */
export function useIsMac() {
  return useSyncExternalStore(
    () => () => {},
    isMac,
    () => false,
  );
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function matchesStep(step: string, e: KeyboardEvent) {
  const parts = step.toLowerCase().split("+");
  const key = parts.pop() || "+"; // "+" itself splits into nothing
  const mods = new Set(parts);
  const wantMeta = mods.has("meta") || (mods.has("mod") && isMac());
  const wantCtrl = mods.has("ctrl") || (mods.has("mod") && !isMac());
  if (e.metaKey !== wantMeta || e.ctrlKey !== wantCtrl || e.altKey !== mods.has("alt")) return false;
  // Shift is implied by punctuation like "?", so only enforce it when explicitly requested.
  if (mods.has("shift") && !e.shiftKey) return false;
  // …but a plain letter key doesn't fire with Shift held ("p" and "shift+p" are different shortcuts).
  if (!mods.has("shift") && e.shiftKey && /^[a-z]$/.test(key)) return false;
  return e.key.toLowerCase() === key;
}

/** Registers global keyboard shortcuts for the lifetime of the component. */
export function useHotkeys(hotkeys: Hotkey[]) {
  const ref = useRef(hotkeys);
  useEffect(() => {
    ref.current = hotkeys;
  });

  useEffect(() => {
    let pending: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function onKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.repeat) return;
      const typing = isTypingTarget(e.target);

      for (const hk of ref.current) {
        if (typing && !hk.allowInInput) continue;
        const steps = hk.keys.split(" ");
        if (steps.length === 2) {
          if (pending === steps[0] && matchesStep(steps[1]!, e)) {
            e.preventDefault();
            pending = null;
            hk.handler(e);
            return;
          }
        } else if (!pending && matchesStep(steps[0]!, e)) {
          e.preventDefault();
          hk.handler(e);
          return;
        }
      }

      // Start a sequence if this key is the first step of any registered sequence.
      const starts = ref.current.some(
        (hk) => (!typing || hk.allowInInput) && hk.keys.includes(" ") && matchesStep(hk.keys.split(" ")[0]!, e),
      );
      pending = starts ? e.key.toLowerCase() : null;
      clearTimeout(timer);
      if (pending) timer = setTimeout(() => (pending = null), SEQUENCE_TIMEOUT_MS);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      clearTimeout(timer);
    };
  }, []);
}
