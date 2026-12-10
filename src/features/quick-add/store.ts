"use client";

/**
 * Tiny external store for the quick-add dialog (read with useSyncExternalStore).
 * Module-level so `openQuickAdd()` works from anywhere, even outside React.
 */
import { useSyncExternalStore } from "react";
import type { Placement } from "@/lib/tasks/placement";

/** Where a task captured from the current view should go unless the text says otherwise. */
export type QuickAddDefaults = {
  placement?: Placement;
  projectId?: string;
  /** Display name for the project chip (optional; looked up from options when missing). */
  projectName?: string;
  /** People linked as "related" by default (names, find-or-create). */
  people?: string[];
};

export type QuickAddOptions = {
  /** Enter keeps the dialog open for rapid capture (Shift+Enter always does). */
  keepOpen?: boolean;
  /** Start listening for speech right away. */
  voice?: boolean;
};

export type QuickAddState = {
  open: boolean;
  prefill: string;
  /** Explicit defaults passed to openQuickAdd (win over view defaults). */
  defaults?: QuickAddDefaults;
  keepOpen: boolean;
  voice: boolean;
  /** Increments on every open so the form remounts with fresh state. */
  session: number;
};

let state: QuickAddState = { open: false, prefill: "", keepOpen: false, voice: false, session: 0 };
const listeners = new Set<() => void>();

function set(next: Partial<QuickAddState>) {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ── View defaults registry (last registered view wins) ───────────────────────

const viewDefaults: { id: number; defaults: QuickAddDefaults }[] = [];
let nextId = 1;

export function registerViewDefaults(defaults: QuickAddDefaults) {
  const id = nextId++;
  viewDefaults.push({ id, defaults });
  return () => {
    const i = viewDefaults.findIndex((d) => d.id === id);
    if (i >= 0) viewDefaults.splice(i, 1);
  };
}

/** Explicit defaults (from openQuickAdd) merged over the current view's defaults. */
export function effectiveDefaults(explicit?: QuickAddDefaults): QuickAddDefaults {
  const view = viewDefaults.at(-1)?.defaults ?? {};
  return { ...view, ...explicit };
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Open quick add programmatically, e.g. `openQuickAdd("Call Anna tomorrow")` or
 * `openQuickAdd("", { placement: { kind: "inbox" } })`. Safe to call outside React.
 */
export function openQuickAdd(prefill = "", defaults?: QuickAddDefaults, options?: QuickAddOptions) {
  set({
    open: true,
    prefill: typeof prefill === "string" ? prefill : "",
    defaults,
    keepOpen: options?.keepOpen ?? false,
    voice: options?.voice ?? false,
    session: state.session + 1,
  });
}

export function closeQuickAdd() {
  if (state.open) set({ open: false });
}

const getState = () => state;

export function useQuickAddState() {
  return useSyncExternalStore(subscribe, getState, getState);
}
