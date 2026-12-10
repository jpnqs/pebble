"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Hydration-safe media query. `serverValue` (default false) is used on the server and during
 * hydration; afterwards the real value is read synchronously (no effect round trip).
 */
export function useMediaQuery(query: string, serverValue = false) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

const noopSubscribe = () => () => {};

/** False on the server and during hydration, true once the client has taken over. */
export function useHydrated() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/** Narrow viewports (below Tailwind's `md`) get bottom sheets. Mobile-first: true until measured. */
export const NARROW_QUERY = "(max-width: 767.98px)";

/** Touch-first devices (no hover-capable fine pointer): enables swipe gestures. */
export const COARSE_POINTER_QUERY = "(pointer: coarse)";
