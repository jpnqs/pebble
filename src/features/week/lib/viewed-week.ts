"use client";

import { useEffect, useSyncExternalStore } from "react";

/** The week the Week view currently shows, so palette commands can step relative to it. */
type ViewedWeek = { weekStart: string; thisWeekStart: string } | null;

let state: ViewedWeek = null;
const listeners = new Set<() => void>();

function set(next: ViewedWeek) {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useViewedWeek() {
  return useSyncExternalStore(subscribe, () => state, () => null);
}

/** Called by the Week view while it is mounted. */
export function useRegisterViewedWeek(weekStart: string, thisWeekStart: string) {
  useEffect(() => {
    set({ weekStart, thisWeekStart });
    return () => set(null);
  }, [weekStart, thisWeekStart]);
}
