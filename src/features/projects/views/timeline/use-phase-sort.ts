"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { dropIndex } from "../../lib/timeline";

/** The phase being dragged to another row: its top edge (follows the pointer) and the row it would land on. */
export type PhaseSort = { id: string; y: number; index: number };
/** A phase with everything expanded under it. */
export type SortBlock = { id: string; top: number; h: number };

const EDGE = 56;

/**
 * Drag a phase row up or down. Works on window listeners (rows re-render under the pointer), starts
 * after a few pixels so clicks stay clicks, scrolls near the edges of the chart or page, and Esc puts
 * the row back. The grip works for mouse, pen and touch; the label itself only for a mouse, so a
 * finger on it still scrolls.
 */
export function usePhaseSort({
  bodyRef,
  scrollerRef,
  headHeight,
  onDrop,
  onCancel,
}: {
  bodyRef: React.RefObject<HTMLDivElement | null>;
  scrollerRef: React.RefObject<HTMLDivElement | null>;
  /** Height of the sticky header that covers the top of the scroller. */
  headHeight: number;
  onDrop: (id: string, index: number) => void;
  /** Let go where it started, or Esc: the row slides back. */
  onCancel: () => void;
}) {
  const [sort, setSort] = useState<PhaseSort | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const callbacks = useRef({ onDrop, onCancel });
  useEffect(() => {
    callbacks.current = { onDrop, onCancel };
  });
  useEffect(() => () => stop.current?.(), []);

  const press = useCallback(
    (e: React.PointerEvent, id: string, blocks: SortBlock[], from: "grip" | "label") => {
      const body = bodyRef.current;
      const own = blocks.find((b) => b.id === id);
      if (!body || !own || blocks.length < 2 || e.button !== 0 || e.ctrlKey || stop.current) return;
      if (from === "label" && e.pointerType !== "mouse") return;

      const pointerId = e.pointerId;
      const threshold = from === "grip" ? 3 : 6;
      const startY = e.clientY;
      const grab = e.clientY - body.getBoundingClientRect().top - own.top;
      const others = blocks.filter((b) => b.id !== id).map((b) => b.h);
      const lowest = others.reduce((n, h) => n + h, 0);
      let pointerY = e.clientY;
      let latest: PhaseSort | null = null;
      let frame = 0;

      const update = () => {
        const y = Math.max(-6, Math.min(lowest + 6, pointerY - body.getBoundingClientRect().top - grab));
        latest = { id, y, index: dropIndex(others, y) };
        setSort(latest);
      };

      const autoScroll = () => {
        frame = requestAnimationFrame(autoScroll);
        const el = scrollerRef.current;
        const inner = el && el.scrollHeight > el.clientHeight + 1 ? el : null;
        const target = inner ?? document.scrollingElement;
        if (!target) return;
        const rect = inner?.getBoundingClientRect();
        const top = rect ? rect.top + headHeight : 0;
        const bottom = rect ? rect.bottom : window.innerHeight;
        const pull = pointerY < top + EDGE ? pointerY - top - EDGE : pointerY > bottom - EDGE ? pointerY - bottom + EDGE : 0;
        if (pull === 0) return;
        const before = target.scrollTop;
        target.scrollTop += (Math.max(-EDGE, Math.min(EDGE, pull)) / EDGE) * 12;
        if (target.scrollTop !== before) update();
      };

      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        pointerY = ev.clientY;
        if (!latest) {
          if (Math.abs(pointerY - startY) < threshold) return;
          document.documentElement.style.cursor = "grabbing";
          frame = requestAnimationFrame(autoScroll);
        }
        update();
      };

      const end = (commit: boolean) => {
        stop.current?.();
        if (!latest) return;
        // The click that follows a drag must not select or open the row.
        const swallow = (ev: MouseEvent) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        window.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 60);
        setSort(null);
        if (commit && latest.index !== blocks.findIndex((b) => b.id === id)) callbacks.current.onDrop(id, latest.index);
        else callbacks.current.onCancel();
      };
      const up = (ev: PointerEvent) => ev.pointerId === pointerId && end(true);
      const cancel = (ev: PointerEvent) => ev.pointerId === pointerId && end(false);
      const blur = () => end(false);
      const key = (ev: KeyboardEvent) => {
        if (ev.key !== "Escape" || !latest) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        end(false);
      };

      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("blur", blur);
      window.addEventListener("keydown", key, true);
      stop.current = () => {
        stop.current = null;
        cancelAnimationFrame(frame);
        document.documentElement.style.cursor = "";
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
        window.removeEventListener("blur", blur);
        window.removeEventListener("keydown", key, true);
      };
    },
    [bodyRef, scrollerRef, headHeight],
  );

  return { sort, press };
}
