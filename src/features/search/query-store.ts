"use client";

import { useSyncExternalStore } from "react";

/**
 * What's typed in the palette. Kept outside React state so a keystroke only re-renders the parts
 * that read it (search results, the empty/searching line), not the palette's whole command list.
 */
let query = "";
const listeners = new Set<() => void>();

export function setPaletteQuery(next: string) {
  if (next === query) return;
  query = next;
  for (const l of listeners) l();
}

export function usePaletteQuery() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => query,
    () => "",
  );
}
