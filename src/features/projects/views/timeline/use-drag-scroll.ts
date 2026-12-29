"use client";

import { useEffect, useRef } from "react";

/** Below this it is still a click. */
const SLACK = 3;
/** Things with a press of their own; everything else on the chart is empty space. */
const TAKEN = "[data-timeline-menu], [data-timeline-item], [data-timeline-label], [data-timeline-label-col], button, a, input, textarea, [role=button]";

function canGrab(scroller: HTMLElement, target: EventTarget | null) {
  if (!(target instanceof Element) || !scroller.contains(target) || target.closest(TAKEN)) return false;
  return scroller.scrollWidth > scroller.clientWidth || (scroller.scrollHeight > scroller.clientHeight && getComputedStyle(scroller).overflowY !== "hidden");
}

/**
 * Drag empty space with the mouse to scroll the chart; fingers and pens scroll natively.
 * `data-pan` on the scroller ("ready" / "on") drives the cursor without a render per move.
 */
export function useDragScroll() {
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  return {
    onPointerOver(e: React.PointerEvent<HTMLElement>) {
      const scroller = e.currentTarget;
      if (stop.current) return;
      if (e.pointerType === "mouse" && canGrab(scroller, e.target)) scroller.dataset.pan = "ready";
      else delete scroller.dataset.pan;
    },
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      const scroller = e.currentTarget;
      if (e.pointerType !== "mouse" || e.button !== 0 || e.ctrlKey || !canGrab(scroller, e.target)) return;
      // The scrollbars belong to the scroller too.
      const box = scroller.getBoundingClientRect();
      if (e.clientX - box.left - scroller.clientLeft >= scroller.clientWidth || e.clientY - box.top - scroller.clientTop >= scroller.clientHeight) return;
      stop.current?.();

      const { pointerId } = e;
      let { clientX: x, clientY: y } = e;
      let moving = false;
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        // Let go outside the window.
        if (!(ev.buttons & 1)) return end();
        if (!moving) {
          if (Math.hypot(ev.clientX - x, ev.clientY - y) < SLACK) return;
          moving = true;
          scroller.dataset.pan = "on";
          scroller.setPointerCapture(pointerId);
        }
        // Step by step, so zooming with the wheel meanwhile doesn't make it jump.
        scroller.scrollLeft -= ev.clientX - x;
        scroller.scrollTop -= ev.clientY - y;
        x = ev.clientX;
        y = ev.clientY;
      };
      const noSelection = (ev: Event) => ev.preventDefault();
      const end = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
        window.removeEventListener("blur", end);
        document.removeEventListener("selectstart", noSelection);
        if (scroller.hasPointerCapture(pointerId)) scroller.releasePointerCapture(pointerId);
        if (moving) scroller.dataset.pan = "ready";
        stop.current = null;
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
      window.addEventListener("blur", end);
      document.addEventListener("selectstart", noSelection);
      stop.current = end;
    },
  };
}
