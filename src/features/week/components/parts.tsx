"use client";

import { motion } from "motion/react";
import { useCallback, useSyncExternalStore } from "react";
import { useResolvedTasks, type TaskView } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { capacityLevel } from "../lib/week";

/** Hydration-safe media query; `null` until mounted, so callers can render a neutral placeholder. */
export function useMediaQuery(query: string): boolean | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => null,
  );
}

/** Thin, calm fill bar: sage while within capacity, warm when over. */
export function CapacityBar({
  planned,
  capacity,
  className,
}: {
  planned: number;
  capacity: number;
  className?: string;
}) {
  const { ratio, over } = capacityLevel(planned, capacity);
  return (
    <div className={cn("h-1 overflow-hidden rounded-full bg-muted", className)} aria-hidden>
      <motion.div
        className={cn("h-full rounded-full", over ? "bg-chart-2" : "bg-primary/60")}
        initial={false}
        animate={{ width: `${ratio * 100}%` }}
        transition={{ type: "spring", stiffness: 140, damping: 24 }}
      />
    </div>
  );
}

/**
 * Keeps tasks in the page pool even while the list that shows them is hidden (e.g. the collapsed
 * Unplanned panel), so a task dragged from there stays visible in its new day.
 */
export function PoolKeeper({ id, tasks }: { id: string; tasks: TaskView[] }) {
  useResolvedTasks(tasks, { listId: id });
  return null;
}

/**
 * Class names for task lists inside narrow week columns: titles wrap to two lines instead of a
 * one-word ellipsis, the row's hover reschedule button and the add row's key hint are hidden
 * (drag, `D` and the detail panel cover rescheduling there).
 */
const COMPACT_CHROME = cn("[&_[data-task-row]_button:has(>svg.lucide-calendar-days)]:hidden", "[&_input~span]:hidden");

export const COMPACT_LIST = cn(
  "[&_[data-task-row]_.min-w-0>div:first-child]:line-clamp-2 [&_[data-task-row]_.min-w-0>div:first-child]:break-words [&_[data-task-row]_.min-w-0>div:first-child]:whitespace-normal",
  COMPACT_CHROME,
);

/**
 * Past days are the narrowest columns: titles stay on one line and end in an ellipsis, so a short
 * column never breaks a word in the middle ("Sketc h…"). The full title is one click away.
 */
export const COMPACT_PAST_LIST = COMPACT_CHROME;

/** Soft highlight while a dragged task hovers a drop area. */
export function dropHighlight(isOver: boolean) {
  return isOver ? "bg-accent/70 ring-2 ring-primary/35" : "ring-0 ring-transparent";
}
