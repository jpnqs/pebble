"use client";

import { useCallback, useSyncExternalStore } from "react";

const NONE = "0:0";

/**
 * How much of the screen the on-screen keyboard covers, from the visual viewport: iOS Safari (and
 * Android Chrome by default) shrink only the visual viewport, so a sheet pinned to the bottom would
 * otherwise sit behind the keyboard. Returns the visible height and the keyboard's height in px,
 * or null while inactive or where the browser has no visual viewport.
 */
export function useKeyboard(active: boolean): { visible: number; keyboard: number } | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const vv = window.visualViewport;
      if (!active || !vv) return () => {};
      vv.addEventListener("resize", onChange);
      vv.addEventListener("scroll", onChange);
      return () => {
        vv.removeEventListener("resize", onChange);
        vv.removeEventListener("scroll", onChange);
      };
    },
    [active],
  );
  // A string snapshot, so React sees a stable value between changes.
  const snapshot = useSyncExternalStore(
    subscribe,
    () => {
      const vv = window.visualViewport;
      if (!active || !vv) return NONE;
      const keyboard = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      return `${Math.round(vv.height)}:${keyboard}`;
    },
    () => NONE,
  );
  if (snapshot === NONE) return null;
  const [visible, keyboard] = snapshot.split(":").map(Number) as [number, number];
  return { visible, keyboard };
}
