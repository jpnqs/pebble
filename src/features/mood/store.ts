"use client";

import { useSyncExternalStore } from "react";

/** Whether the check-in dialog is open (`Shift+M`, palette). */
let open = false;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const checkInDialog = {
  open() {
    open = true;
    listeners.forEach((l) => l());
  },
  close() {
    open = false;
    listeners.forEach((l) => l());
  },
};

export function useCheckInDialog() {
  return useSyncExternalStore(subscribe, () => open, () => false);
}

// ── "Breathe for a minute?" after a rough check-in (per device, once a day) ──

const OFFER_KEY = "pebble:mood-breathe-offer";

export const breatheOffer = {
  /** The day the offer last showed on this device. */
  shownOn(): string | null {
    try {
      return localStorage.getItem(OFFER_KEY);
    } catch {
      return null;
    }
  },
  markShown(day: string) {
    try {
      localStorage.setItem(OFFER_KEY, day);
    } catch {
      // Storage blocked: it may show again today, which is harmless.
    }
  },
};
