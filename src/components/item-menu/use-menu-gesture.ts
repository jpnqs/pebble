"use client";

import { useEffect, useRef } from "react";

const HOLD_MS = 450;
/** Fields keep the browser's own menu (paste, spelling). */
const NATIVE = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";
/** A finger is never quite still; more than this is a scroll or a drag. */
const SLACK = 8;

/**
 * Right-click with a mouse, press and hold with a finger or pen. The hold is timed here instead of
 * waiting for `contextmenu`, which iOS never sends. When the menu opens, a drag that was about to
 * start is called off and the click that follows the lifted finger is swallowed.
 *
 * `onRelease`: for items a hold picks up to drag. The menu waits until the finger lifts without
 * having moved, so holding and dragging keeps working.
 */
export function useMenuGesture(open: (at: { el: Element; x: number; y: number; touch: boolean }) => void, { onRelease = false } = {}) {
  const hold = useRef<{ stop: () => void } | null>(null);
  const pointer = useRef<{ type: string; opened: boolean }>({ type: "mouse", opened: false });
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => () => hold.current?.stop(), []);

  /** Popovers bubble through React too; text fields keep their native menu; an item inside an item has its own. */
  const inside = (e: React.SyntheticEvent) => {
    if (!(e.target instanceof Element) || !e.currentTarget.contains(e.target) || e.target.closest(NATIVE)) return false;
    const owner = e.target.closest("[data-item-menu]");
    return !owner || owner === e.currentTarget || !e.currentTarget.contains(owner);
  };

  function openTouch(el: Element, pointerId: number, x: number, y: number) {
    hold.current?.stop();
    pointer.current.opened = true;
    // Letting go of the capture cancels the bar drag that began with this press.
    for (let node: Element | null = el; node; node = node.parentElement) {
      if (node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
    }
    // A swipe (motion) follows the finger on the window: end it, or sliding on would swipe the row under the menu.
    window.dispatchEvent(new PointerEvent("pointercancel", { pointerId, pointerType: "touch", isPrimary: true }));
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    const lifted = () => {
      window.removeEventListener("pointerup", lifted, true);
      window.removeEventListener("pointercancel", lifted, true);
      setTimeout(() => window.removeEventListener("click", swallow, true), 60);
    };
    if (onRelease) lifted();
    window.addEventListener("pointerup", lifted, true);
    window.addEventListener("pointercancel", lifted, true);
    navigator.vibrate?.(8);
    latest.current({ el, x, y, touch: true });
  }

  return {
    onPointerDownCapture(e: React.PointerEvent) {
      hold.current?.stop();
      if (!inside(e)) return;
      pointer.current = { type: e.pointerType, opened: false };
      const el = e.target as Element;
      // The grip is held to drag.
      if (e.pointerType === "mouse" || !e.isPrimary || el.closest("[data-timeline-grip]")) return;
      const { pointerId, clientX: x, clientY: y } = e;
      const moved = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId || Math.hypot(ev.clientX - x, ev.clientY - y) > SLACK) stop();
      };
      let held = false;
      const timer = setTimeout(() => {
        if (onRelease) held = true;
        else openTouch(el, pointerId, x, y);
      }, HOLD_MS);
      const lift = () => {
        const openNow = held;
        stop();
        if (openNow) openTouch(el, pointerId, x, y);
      };
      const stop = () => {
        clearTimeout(timer);
        window.removeEventListener("pointermove", moved, true);
        window.removeEventListener("pointerup", lift, true);
        window.removeEventListener("pointercancel", stop, true);
        hold.current = null;
      };
      window.addEventListener("pointermove", moved, true);
      window.addEventListener("pointerup", lift, true);
      window.addEventListener("pointercancel", stop, true);
      hold.current = { stop };
    },
    onContextMenu(e: React.MouseEvent) {
      if (!inside(e)) return;
      e.preventDefault();
      // Sent by the menu key (`ItemMenuHost`): not a pointer at all.
      const byKey = !e.nativeEvent.isTrusted;
      // Android sends this for the same hold: the timer above already has it covered.
      if (!byKey && pointer.current.type !== "mouse") return;
      const touch = byKey && window.matchMedia("(pointer: coarse)").matches;
      latest.current({ el: e.target as Element, x: e.clientX, y: e.clientY, touch });
    },
  };
}
