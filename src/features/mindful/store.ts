"use client";

import { useSyncExternalStore } from "react";
import { todayIn } from "@/lib/dates";
import type { MindfulState } from "./actions";
import { acknowledge, parseState, pauseToday, resume, type MomentKind, type NudgeState } from "./lib/schedule";

/**
 * Client side of mindful moments. Per device (localStorage): the nudge timers and whether browser
 * notifications are on. Per account (server): the settings, cached here once loaded so the settings
 * card can update the running host without a reload.
 */

const STATE_KEY = "pebble:mindful";
const NOTIFY_KEY = "pebble:mindful-notify";

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => (e.key === STATE_KEY || e.key === NOTIFY_KEY) && l();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

// ── Nudge timers ─────────────────────────────────────────────────────────────

export function readNudgeState(now = Date.now()): NudgeState {
  try {
    return parseState(JSON.parse(localStorage.getItem(STATE_KEY) ?? "null"), now);
  } catch {
    return parseState(null, now);
  }
}

export function writeNudgeState(state: NudgeState) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Private mode: timers only last for this page.
  }
  emit();
}

function update(fn: (s: NudgeState, now: number) => NudgeState) {
  const now = Date.now();
  writeNudgeState(fn(readNudgeState(now), now));
}

let config: MindfulState | null = null;

export const mindful = {
  /** A moment was taken or skipped: its timer starts over. */
  acknowledge(kind: MomentKind) {
    update((s, now) => acknowledge(s, kind, now));
  },
  pauseToday() {
    const today = config?.today ?? todayIn(config?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
    update((s) => pauseToday(s, today));
  },
  resume() {
    update((s, now) => resume(s, now));
  },
};

/** Paused for today? (Read on demand, e.g. to label a palette command.) */
export function isPausedToday() {
  const s = readNudgeState();
  const today = config?.today ?? todayIn(config?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  return s.pausedOn === today;
}

// ── Settings cache ───────────────────────────────────────────────────────────

export function setMindfulConfig(next: MindfulState | null) {
  config = next;
  emit();
}

/** Settings saved in the settings card: the running host picks them up right away. */
export function patchMindfulSettings(settings: MindfulState["settings"]) {
  if (config) setMindfulConfig({ ...config, settings });
}

export function useMindfulConfig() {
  return useSyncExternalStore(subscribe, () => config, () => null);
}

// ── Browser notifications (per device) ───────────────────────────────────────

export type NotifySupport = "unsupported" | "denied" | "default" | "granted";

export function notifySupport(): NotifySupport {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

function readNotify() {
  try {
    return localStorage.getItem(NOTIFY_KEY) === "1";
  } catch {
    return false;
  }
}

export function setNotifyEnabled(on: boolean) {
  try {
    if (on) localStorage.setItem(NOTIFY_KEY, "1");
    else localStorage.removeItem(NOTIFY_KEY);
  } catch {}
  emit();
}

/** Browser notifications are wanted on this device and allowed by the browser. */
export function notifyReady() {
  return readNotify() && notifySupport() === "granted";
}

export function useNotifyEnabled() {
  return useSyncExternalStore(subscribe, readNotify, () => false);
}
