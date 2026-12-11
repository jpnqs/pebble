"use client";

/** The open meeting's AI actions, so the palette can offer them while a meeting page is shown. */
import { useSyncExternalStore } from "react";

export type MeetingAiActions = { summarize: () => void; findActionItems: () => void };

let current: MeetingAiActions | null = null;
const listeners = new Set<() => void>();

export function setMeetingAiActions(next: MeetingAiActions | null) {
  current = next;
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

export function useMeetingAiActions() {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}
