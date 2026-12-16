"use client";

/**
 * Small client store of the user's people (for pickers and palette commands), loaded through the
 * read-only `listPeopleOptions` action. Call `refreshPeople()` after anything that adds/renames people.
 */
import { useEffect, useSyncExternalStore } from "react";
import { todayIn } from "@/lib/dates";
import { listPeopleOptions, type PersonOption } from "./actions";

type State = { people: PersonOption[]; today: string | null; dueCount: number; loaded: boolean };

let state: State = { people: [], today: null, dueCount: 0, loaded: false };
let inflight: Promise<void> | null = null;
let newPersonRequest = 0;
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** (Re)load the options. Concurrent calls share one request. */
export function refreshPeople() {
  inflight ??= listPeopleOptions()
    .then((res) => set({ ...res, loaded: true }))
    .catch(() => set({ loaded: true }))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** People options, loaded on first use. */
export function usePeopleOptions() {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => state);
  useEffect(() => {
    if (!state.loaded) void refreshPeople();
  }, []);
  return snapshot;
}

/** The user's today (from the server once loaded; the browser's day until then). */
export function peopleToday() {
  return state.today ?? todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);
}

// ── "New person" requests (palette → directory) ─────────────────────────────

const requestListeners = new Set<() => void>();

export function requestNewPerson() {
  newPersonRequest += 1;
  requestListeners.forEach((l) => l());
}

export function useNewPersonRequest() {
  return useSyncExternalStore(
    (l) => {
      requestListeners.add(l);
      return () => requestListeners.delete(l);
    },
    () => newPersonRequest,
    () => 0,
  );
}

// ── "Nudge together" requests (palette → Waiting on) ─────────────────────────

let batchNudgeRequest = 0;
const batchListeners = new Set<() => void>();

export function requestBatchNudge() {
  batchNudgeRequest += 1;
  batchListeners.forEach((l) => l());
}

export function useBatchNudgeRequest() {
  return useSyncExternalStore(
    (l) => {
      batchListeners.add(l);
      return () => batchListeners.delete(l);
    },
    () => batchNudgeRequest,
    () => 0,
  );
}
