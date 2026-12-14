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
