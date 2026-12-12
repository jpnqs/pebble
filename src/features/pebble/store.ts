"use client";

import { useSyncExternalStore } from "react";
import type { Outfit } from "./lib/items";

/**
 * Whether Pebble Mode is open, and what Pebble wears (cached per device so the mascot dresses up
 * before the server answers). Module singleton read with `useSyncExternalStore`.
 */
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

let open = false;

export const pebbleMode = {
  open() {
    open = true;
    emit();
  },
  close() {
    open = false;
    emit();
  },
  toggle() {
    open = !open;
    emit();
  },
};

export function usePebbleModeOpen() {
  return useSyncExternalStore(subscribe, () => open, () => false);
}

// ── Outfit (per account, cached on this device) ──────────────────────────────

const OUTFIT_KEY = "pebble:outfit";
const NONE: Outfit = {};
let outfit: Outfit | null = null;
let fetched = false;

function readOutfit(): Outfit {
  if (outfit) return outfit;
  try {
    outfit = JSON.parse(localStorage.getItem(OUTFIT_KEY) ?? "{}") as Outfit;
  } catch {
    outfit = {};
  }
  return outfit;
}

export function setOutfit(next: Outfit) {
  outfit = next;
  try {
    localStorage.setItem(OUTFIT_KEY, JSON.stringify(next));
  } catch {}
  emit();
}

/** What Pebble wears. Asks the server once per page load; the device cache shows it meanwhile. */
export function useOutfit(): Outfit {
  return useSyncExternalStore(
    (l) => {
      if (!fetched) {
        fetched = true;
        void import("./actions").then(({ getOutfit }) => getOutfit()).then(setOutfit, () => {});
      }
      return subscribe(l);
    },
    readOutfit,
    () => NONE,
  );
}
