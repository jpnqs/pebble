"use client";

/**
 * Tiny client stores for meeting data loaded through read-only actions:
 * picker options (people, projects) and recent meetings (palette commands).
 */
import { useEffect, useSyncExternalStore } from "react";
import { loadMeetingOptions, loadRecentMeetings, type MeetingOptions, type RecentMeeting } from "../actions";

function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      for (const l of listeners) l();
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}

// ── Picker options ───────────────────────────────────────────────────────────

const optionsStore = createStore<MeetingOptions | null>(null);
let optionsLoading: Promise<void> | null = null;

/** (Re)load people and projects for the pickers. */
export function refreshMeetingOptions() {
  optionsLoading ??= loadMeetingOptions()
    .then((o) => optionsStore.set(o))
    .catch(() => {})
    .finally(() => (optionsLoading = null));
  return optionsLoading;
}

/** People + projects for pickers; loads on first use. `null` while loading. */
export function useMeetingOptions() {
  const value = useSyncExternalStore(optionsStore.subscribe, optionsStore.get, () => null);
  useEffect(() => {
    void refreshMeetingOptions();
  }, []);
  return value;
}

// ── Recent meetings (palette) ────────────────────────────────────────────────

type Recent = { today: string; meetings: RecentMeeting[] } | null;
const recentStore = createStore<Recent>(null);
let recentLoading: Promise<void> | null = null;

export function refreshRecentMeetings() {
  recentLoading ??= loadRecentMeetings()
    .then((r) => recentStore.set(r))
    .catch(() => {})
    .finally(() => (recentLoading = null));
  return recentLoading;
}

/** Recent meetings; (re)loads whenever `active` turns true (e.g. the palette opens). */
export function useRecentMeetings(active: boolean) {
  const value = useSyncExternalStore(recentStore.subscribe, recentStore.get, () => null);
  useEffect(() => {
    if (active) void refreshRecentMeetings();
  }, [active]);
  return value;
}
