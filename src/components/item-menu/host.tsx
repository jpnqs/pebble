"use client";

import { useEffect } from "react";
import { ItemMenu } from "./menu";
import { itemMenu, useOpenItemMenu } from "./store";

const FIELD = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

/** The item the menu key is about: the focused one, or the list's selection when focus is elsewhere. */
function itemForKey(): HTMLElement | null {
  const focused = document.activeElement?.closest<HTMLElement>("[data-item-menu]") ?? null;
  // In a list with a selection (J/K), the highlight counts, not the button that was clicked last.
  if (focused && focused.dataset.itemMenu !== "idle") return focused;
  return document.querySelector<HTMLElement>('[data-item-menu="selected"]') ?? focused;
}

/** Renders the open context menu and opens it with the keyboard (Shift F10 or the menu key). */
export function ItemMenuHost() {
  const current = useOpenItemMenu();

  useEffect(() => {
    let keyAt = -Infinity;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "ContextMenu" && !(e.key === "F10" && e.shiftKey)) return;
      if (e.ctrlKey || e.altKey || e.metaKey || document.activeElement?.closest(FIELD)) return;
      // An open menu or dialog on top of the page has the keyboard.
      if (document.querySelector('[role="menu"][data-state="open"]')) return;
      const item = itemForKey();
      const dialog = document.querySelector('[role="dialog"][data-state="open"]:not([data-task-detail])');
      if (!item || (dialog && !dialog.contains(item))) return;
      e.preventDefault();
      e.stopPropagation();
      keyAt = e.timeStamp;
      item.scrollIntoView({ block: "nearest" });
      const box = item.getBoundingClientRect();
      item.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: box.left + Math.min(36, box.width / 2),
          clientY: Math.min(box.bottom, box.top + 40),
        }),
      );
    }
    // The browser sends its own `contextmenu` for the same key a moment later.
    function onNative(e: MouseEvent) {
      if (!e.isTrusted || e.timeStamp - keyAt > 600) return;
      e.preventDefault();
      e.stopPropagation();
    }
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("contextmenu", onNative, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("contextmenu", onNative, true);
    };
  }, []);

  return current && <ItemMenu state={current.state} content={current.content} onClose={itemMenu.close} />;
}
