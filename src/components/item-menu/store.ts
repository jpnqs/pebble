"use client";

import { useSyncExternalStore } from "react";
import type { MenuContent, MenuState } from "./menu";

/** The one context menu that is open in the app (rendered by `ItemMenuHost`). */
type Current = { state: MenuState; content: MenuContent; build: () => MenuContent | null; from: Element | null };

let current: Current | null = null;
/** The "⋯" button that was pressed while its own menu was open. */
let pressed: Element | null = null;
const listeners = new Set<() => void>();

function set(next: Current | null) {
  current = next;
  listeners.forEach((l) => l());
}

export const itemMenu = {
  /** Open a menu at a point. `build` runs now, and again on `refresh()`; null means there is nothing to do here. */
  open(at: { x: number; y: number; touch: boolean }, build: () => MenuContent | null, from: Element | null = null) {
    const content = build();
    if (!content) return false;
    set({ state: { ...at, open: true, nonce: (current?.state.nonce ?? 0) + 1 }, content, build, from });
    return true;
  },
  /** Something a menu lists has loaded: show it if that menu is still open. */
  refresh() {
    if (!current?.state.open) return;
    set({ ...current, content: current.build() ?? current.content });
  },
  press(button: Element) {
    pressed = current?.state.open && current.from === button ? button : null;
  },
  pressedOpen(button: Element) {
    const was = pressed === button;
    pressed = null;
    return was;
  },
  close() {
    if (current?.state.open) set({ ...current, state: { ...current.state, open: false } });
  },
};

export function useOpenItemMenu() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}
