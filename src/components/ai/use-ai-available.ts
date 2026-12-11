"use client";

import { useEffect, useSyncExternalStore } from "react";
import { aiAvailable } from "@/features/settings/actions";

/**
 * Whether AI buttons should show (the user saved an Anthropic key). Asked once per page load and
 * shared by every component; Settings updates it when a key is saved or removed.
 */
let value: boolean | null = null;
let request: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function setAiAvailable(next: boolean) {
  value = next;
  for (const l of listeners) l();
}

function load() {
  request ??= aiAvailable()
    .then(setAiAvailable)
    .catch(() => setAiAvailable(false));
  return request;
}

export function useAiAvailable() {
  const current = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => value,
    () => null,
  );
  useEffect(() => {
    if (value === null) void load();
  }, []);
  return current === true;
}
