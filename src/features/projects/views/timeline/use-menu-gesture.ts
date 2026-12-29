"use client";

import { useEffect, useRef } from "react";

const HOLD_MS = 450;
/** A finger is never quite still; more than this is a scroll or a drag. */
const SLACK = 8;

/**
 * Right-click with a mouse, press and hold with a finger or pen. The hold is timed here instead of
 * waiting for `contextmenu`, which iOS never sends. When the menu opens, a drag that was about to
 * start is called off and the click that follows the lifted finger is swallowed.
 */
export function useMenuGesture(open: (at: { el: Element; x: number; y: number; touch: boolean }) => void) {
  const hold = useRef<{ stop: () => void } | null>(null);
  const pointer = useRef<{ type: string; opened: boolean }>({ type: "mouse", opened: false });
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => () => hold.current?.stop(), []);

  /** Popovers rendered by the chart bubble through React too; their own menus (text fields) stay native. */
  const inside = (e: React.SyntheticEvent) => e.target instanceof Element && e.currentTarget.contains(e.target);

  function openTouch(el: Element, pointerId: number, x: number, y: number) {
    hold.current?.stop();
    pointer.current.opened = true;
    // Letting go of the capture cancels the bar drag that began with this press.
    for (let node: Element | null = el; node; node = node.parentElement) {
      if (node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
    }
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
      const timer = setTimeout(() => openTouch(el, pointerId, x, y), HOLD_MS);
      const stop = () => {
        clearTimeout(timer);
        window.removeEventListener("pointermove", moved, true);
        window.removeEventListener("pointerup", stop, true);
        window.removeEventListener("pointercancel", stop, true);
        hold.current = null;
      };
      window.addEventListener("pointermove", moved, true);
      window.addEventListener("pointerup", stop, true);
      window.addEventListener("pointercancel", stop, true);
      hold.current = { stop };
    },
    onContextMenu(e: React.MouseEvent) {
      if (!inside(e)) return;
      e.preventDefault();
      // Android sends this for the same hold: the timer above already has it covered.
      if (pointer.current.type !== "mouse") return;
      latest.current({ el: e.target as Element, x: e.clientX, y: e.clientY, touch: false });
    },
  };
}
