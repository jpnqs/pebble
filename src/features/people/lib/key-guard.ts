"use client";

/**
 * Extra list keys of the people feature (U / R on waiting items) share letters with the global
 * `g <key>` go-to sequences, so ignore a key typed right after "g" and while a dialog or menu is open.
 */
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

export function peopleKeysBlocked() {
  if (previous?.key === "g" && Date.now() - previous.at < 1000) return true;
  const dialog = document.querySelector('[role="dialog"][data-state="open"]:not([data-task-detail])');
  const menu = document.querySelector('[role="menu"][data-state="open"]');
  return Boolean(dialog || menu);
}

/** The task id selected (keyboard highlight) inside the task list with this id, if any. */
export function selectedTaskIn(listId: string): string | null {
  const row = document.querySelector<HTMLElement>(
    `[data-task-list="${CSS.escape(listId)}"] [data-task-row][aria-selected="true"]`,
  );
  return row?.dataset.taskRow ?? null;
}
