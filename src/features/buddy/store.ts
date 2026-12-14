"use client";

import { useMemo, useSyncExternalStore } from "react";
import { parseSpot, type BuddySpot } from "./spot";

/**
 * Signals the buddy reacts to. Features report what's happening (`buddy.think(promise)`,
 * `buddy.listen()`, `buddy.celebrate()`); the buddy turns them into a mood. Client-only, no React
 * state in the callers, so reporting is free when the buddy is hidden.
 */
type Signals = {
  thinking: number;
  listening: number;
  /** Bumped on every celebration; `big` for milestones (inbox zero, a finished day). */
  celebration: { n: number; big: boolean };
  /** Bumped on every mood check-in: Pebble comforts, nods or cheers (`reactionFor()` in features/mood). */
  feeling: { n: number; reaction: "comfort" | "nod" | "cheer" };
};

let signals: Signals = { thinking: 0, listening: 0, celebration: { n: 0, big: false }, feeling: { n: 0, reaction: "nod" } };
const listeners = new Set<() => void>();

function set(patch: Partial<Signals>) {
  signals = { ...signals, ...patch };
  for (const l of listeners) l();
}

export const buddy = {
  /** Shows "thinking" until the promise settles. Returns the same promise. */
  think<T>(promise: Promise<T>): Promise<T> {
    set({ thinking: signals.thinking + 1 });
    const done = () => set({ thinking: Math.max(0, signals.thinking - 1) });
    promise.then(done, done);
    return promise;
  },
  /** Shows "talking" until the returned function is called. */
  listen(): () => void {
    set({ listening: signals.listening + 1 });
    let released = false;
    return () => {
      if (released) return;
      released = true;
      set({ listening: Math.max(0, signals.listening - 1) });
    };
  },
  celebrate(big = false) {
    set({ celebration: { n: signals.celebration.n + 1, big } });
  },
  /** The user said how they feel: a hug for a rough day, a nod for okay, a happy squish for a good one. */
  feel(reaction: Signals["feeling"]["reaction"]) {
    set({ feeling: { n: signals.feeling.n + 1, reaction } });
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** For event-style listeners (e.g. reacting once per celebration). */
export const subscribeBuddySignals = subscribe;
export const getBuddySignals = () => signals;

export function useBuddySignals() {
  return useSyncExternalStore(subscribe, () => signals, () => signals);
}

// ── Visibility (per device) ──────────────────────────────────────────────────

const KEY = "pebble:buddy-hidden";
const visibilityListeners = new Set<() => void>();

function readHidden() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setBuddyHidden(hidden: boolean) {
  try {
    if (hidden) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: this page only.
  }
  for (const l of visibilityListeners) l();
}

export function useBuddyHidden() {
  return useSyncExternalStore(
    (l) => {
      visibilityListeners.add(l);
      const onStorage = (e: StorageEvent) => e.key === KEY && l();
      window.addEventListener("storage", onStorage);
      return () => {
        visibilityListeners.delete(l);
        window.removeEventListener("storage", onStorage);
      };
    },
    readHidden,
    () => true,
  );
}

// ── Where the user dragged it (per device) ──────────────────────────────────

const SPOT_KEY = "pebble:buddy-spot";
const spotListeners = new Set<() => void>();

function readSpotRaw() {
  try {
    return localStorage.getItem(SPOT_KEY);
  } catch {
    return null;
  }
}

/** Remembers a dragged-to spot; `null` puts the buddy back in its usual corner. */
export function setBuddySpot(spot: BuddySpot | null) {
  try {
    if (spot) localStorage.setItem(SPOT_KEY, JSON.stringify(spot));
    else localStorage.removeItem(SPOT_KEY);
  } catch {
    // Private mode: this page only.
  }
  for (const l of spotListeners) l();
}

export function useBuddySpot(): BuddySpot | null {
  const raw = useSyncExternalStore(
    (l) => {
      spotListeners.add(l);
      const onStorage = (e: StorageEvent) => e.key === SPOT_KEY && l();
      window.addEventListener("storage", onStorage);
      return () => {
        spotListeners.delete(l);
        window.removeEventListener("storage", onStorage);
      };
    },
    readSpotRaw,
    () => null,
  );
  return useMemo(() => parseSpot(raw), [raw]);
}

// ── Size on phones (per device) ─────────────────────────────────────────────

export const BUDDY_SIZES = ["normal", "bigger", "biggest"] as const;
export type BuddySize = (typeof BUDDY_SIZES)[number];
/** How much bigger than normal each size is. */
export const BUDDY_SCALE: Record<BuddySize, number> = { normal: 1, bigger: 1.5, biggest: 2 };

const SIZE_KEY = "pebble:buddy-size";
const sizeListeners = new Set<() => void>();

function readSize(): BuddySize {
  try {
    const v = localStorage.getItem(SIZE_KEY);
    if (v && (BUDDY_SIZES as readonly string[]).includes(v)) return v as BuddySize;
  } catch {}
  return "normal";
}

export function setBuddySize(size: BuddySize) {
  try {
    if (size === "normal") localStorage.removeItem(SIZE_KEY);
    else localStorage.setItem(SIZE_KEY, size);
  } catch {
    // Private mode: this page only.
  }
  for (const l of sizeListeners) l();
}

export function useBuddySize(): BuddySize {
  return useSyncExternalStore(
    (l) => {
      sizeListeners.add(l);
      const onStorage = (e: StorageEvent) => e.key === SIZE_KEY && l();
      window.addEventListener("storage", onStorage);
      return () => {
        sizeListeners.delete(l);
        window.removeEventListener("storage", onStorage);
      };
    },
    readSize,
    () => "normal" as BuddySize,
  );
}
