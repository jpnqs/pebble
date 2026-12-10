"use client";

/**
 * Keyboard selection across all task lists on a page. One task is selected at a time; the list
 * that owns it handles the list shortcuts. J/K past the end of a list continues in the next list.
 */
import { createStore, useStore } from "./create-store";

export type Selection = { listId: string | null; taskId: string | null; index: number };

export const selectionStore = createStore<Selection>({ listId: null, taskId: null, index: 0 });

export function select(listId: string, taskId: string | null, index: number) {
  selectionStore.set((s) => (s.listId === listId && s.taskId === taskId && s.index === index ? s : { listId, taskId, index }));
}

export function clearSelection() {
  selectionStore.set({ listId: null, taskId: null, index: 0 });
}

export function useSelection() {
  return useStore(selectionStore);
}

/** Lists on the page in DOM order (each list root has `data-task-list=<id>`). */
export function listIdsInDom(): string[] {
  return [...document.querySelectorAll<HTMLElement>("[data-task-list]")]
    .filter((el) => el.dataset.taskCount !== "0")
    .map((el) => el.dataset.taskList!);
}

// ── Key guard ────────────────────────────────────────────────────────────────
// List keys share letters with the global `g <key>` go-to sequences; ignore a key typed right after "g".
let previous: { key: string; at: number } | null = null;
let current: { key: string; at: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.repeat) return;
      previous = current;
      current = { key: e.key.toLowerCase(), at: Date.now() };
    },
    { capture: true },
  );
}

/** True when list shortcuts should not react (go-to sequence, open dialog, …). */
export function listKeysBlocked() {
  if (previous?.key === "g" && Date.now() - previous.at < 1000) return true;
  const dialog = document.querySelector('[role="dialog"][data-state="open"]:not([data-task-detail])');
  const menu = document.querySelector('[role="menu"][data-state="open"], [role="listbox"]');
  return Boolean(dialog || menu);
}
