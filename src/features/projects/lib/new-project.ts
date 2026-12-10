"use client";

import { useSyncExternalStore } from "react";

/**
 * "Open the new-project row" request, so the palette can ask the overview to start creating a project
 * (the overview consumes it on mount or right away when it is already open).
 */
let requested = 0;
const listeners = new Set<() => void>();

export function requestNewProject() {
  requested++;
  listeners.forEach((l) => l());
}

/** Returns a counter that increases with every request; consumers compare it with what they handled. */
export function useNewProjectRequests() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => requested,
    () => 0,
  );
}
