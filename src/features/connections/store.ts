"use client";

import { useSyncExternalStore } from "react";

/** How many sent tasks wait for an answer, as last checked by `ConnectionsHost` (for the palette). */
let incoming = 0;
const listeners = new Set<() => void>();

export function setIncomingCount(n: number) {
  if (n === incoming) return;
  incoming = n;
  listeners.forEach((l) => l());
}

export function useIncomingCount() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => incoming,
    () => 0,
  );
}
