"use client";

import { useSyncExternalStore } from "react";
import { parseSession, type FocusSession } from "./lib/session";

/**
 * Whether the focus screen is open, which task it should offer first, and the running session
 * (kept on this device so a reload or a closed tab doesn't lose it).
 */
const KEY = "pebble:focus-session";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export type OfferedTask = { id: string; title: string };
type ScreenState = { open: boolean; task: OfferedTask | null };
const CLOSED: ScreenState = { open: false, task: null };
let screen: ScreenState = CLOSED;

export const focusScreen = {
  /** Opens the focus screen, offering `task` first; a running session always wins. */
  open(task: OfferedTask | null = null) {
    screen = { open: true, task };
    emit();
  },
  close() {
    screen = CLOSED;
    emit();
  },
  isOpen: () => screen.open,
};

export function useFocusScreen() {
  return useSyncExternalStore(subscribe, () => screen, () => CLOSED);
}

// ── Running session (per device) ─────────────────────────────────────────────

let cached: { raw: string | null; session: FocusSession | null } = { raw: null, session: null };

export function readSession(): FocusSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== cached.raw) cached = { raw, session: raw ? parseSession(JSON.parse(raw)) : null };
  } catch {
    // Storage unavailable: keep what this page wrote.
  }
  return cached.session;
}

export function writeSession(session: FocusSession | null) {
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: the session lives as long as the page.
    cached = { raw: null, session };
  }
  emit();
}

export function useSession() {
  return useSyncExternalStore(subscribe, readSession, () => null);
}
