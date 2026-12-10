"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Focus mode: hides the app chrome and secondary sections so only what matters now is on screen.
 * Remembered per device. The `<html data-focus-mode>` attribute drives the `focus-mode:` Tailwind
 * variant, so any element can opt out with `focus-mode:hidden`.
 */

const KEY = "taskify:focus-mode";
const listeners = new Set<() => void>();

function read() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setFocusMode(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: keep it for this page only.
  }
  for (const l of listeners) l();
}

export function toggleFocusMode() {
  setFocusMode(!read());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useFocusMode() {
  return useSyncExternalStore(subscribe, read, () => false);
}

/** Mirrors the state onto `<html>` for the `focus-mode:` variant. Mounted once in the shell. */
export function FocusModeAttribute() {
  const on = useFocusMode();
  useEffect(() => {
    const root = document.documentElement;
    if (on) root.dataset.focusMode = "";
    else delete root.dataset.focusMode;
    return () => {
      delete root.dataset.focusMode;
    };
  }, [on]);
  return null;
}
