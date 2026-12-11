"use client";

import {
  defaultDropAnimationSideEffects,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useCallback, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { projectColor, useTaskActions, type TaskListCtx, type TaskView } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { isSamePlace, nearestInDirection, parseDropId, placementFor, type Direction, type DropTarget } from "../lib/week";

const ARROWS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

/** Arrow keys jump between drop areas (day columns, tray, unplanned) instead of moving pixel by pixel. */
const coordinateGetter: KeyboardCoordinateGetter = (event, { context, currentCoordinates }) => {
  const dir = ARROWS[event.code];
  if (!dir) return undefined;
  event.preventDefault();
  const { droppableRects, droppableContainers, collisionRect, over } = context;
  if (!collisionRect) return currentCoordinates;
  const boxes = droppableContainers.getEnabled().flatMap((c) => {
    const box = droppableRects.get(c.id);
    return box ? [{ key: c.id, box }] : [];
  });
  const from = (over && droppableRects.get(over.id)) || collisionRect;
  const target = nearestInDirection(from, boxes, dir);
  const box = target !== null ? droppableRects.get(target) : undefined;
  if (!box) return currentCoordinates;
  return {
    x: box.left + box.width / 2 - collisionRect.width / 2,
    y: box.top + Math.min(box.height / 2, 48) - collisionRect.height / 2,
  };
};

/** Pointer first (precise for mouse/touch); keyboard drags fall back to overlap. */
const collisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

/** Back to the original spot (cancel / same place): dnd-kit's default glide. */
const returnAnimation: DropAnimation = {
  duration: 220,
  easing: "cubic-bezier(0.25, 1, 0.5, 1)",
  sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: "0.4" } } }),
};

/** Moved somewhere else: the row reappears there on its own, so the card just settles and fades. */
const settleAnimation: DropAnimation = {
  duration: 180,
  easing: "ease-out",
  keyframes: ({ transform }) => [
    { opacity: 1, transform: CSS.Transform.toString(transform.initial) },
    { opacity: 0, transform: CSS.Transform.toString({ ...transform.initial, scaleX: 0.97, scaleY: 0.97 }) },
  ],
};

const noopSubscribe = () => () => {};
function useMounted() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

type DropData = { label: string };

/**
 * Drag and drop for the week: tasks (via `DragSurface`) onto days, the tray or the unplanned list
 * (via `useWeekDroppable`). Moves go through `useTaskActions().move`, so they are optimistic with undo.
 */
export function WeekDnd({ ctx, children }: { ctx: TaskListCtx; children: React.ReactNode }) {
  const t = useTranslations("week.drag");
  const actions = useTaskActions(ctx);
  const mounted = useMounted();
  const [active, setActive] = useState<TaskView | null>(null);
  const [dropAnimation, setDropAnimation] = useState<DropAnimation>(returnAnimation);
  const keyGuard = useRef<(() => void) | null>(null);

  // Stable id, so dnd-kit's generated aria ids match between server and client.
  const dndId = useId();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 280, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );

  const stopGuard = () => {
    keyGuard.current?.();
    keyGuard.current = null;
  };

  function onDragStart(event: DragStartEvent) {
    setActive((event.active.data.current?.task as TaskView | undefined) ?? null);
    setDropAnimation(returnAnimation);
    // While dragging with the keyboard, arrows/Enter must not also drive the task lists' global keys.
    if (event.activatorEvent instanceof KeyboardEvent) {
      const stop = (e: KeyboardEvent) => e.stopPropagation();
      document.addEventListener("keydown", stop);
      keyGuard.current = () => document.removeEventListener("keydown", stop);
    }
  }

  function onDragEnd(event: DragEndEvent) {
    stopGuard();
    const task = event.active.data.current?.task as TaskView | undefined;
    const target = parseDropId(event.over?.id);
    setActive(null);
    if (!task || !target || isSamePlace(task, target)) return;
    setDropAnimation(settleAnimation);
    void actions.move(task, placementFor(target));
  }

  const label = (id: string | number | undefined, over: { data: { current?: unknown } } | null) =>
    (over?.data.current as DropData | undefined)?.label ?? String(id ?? "");
  const title = (a: { data: { current?: unknown } }) => (a.data.current as { task?: TaskView } | undefined)?.task?.title ?? "";

  const announcements: Announcements = {
    onDragStart: ({ active: a }) => t("picked", { title: title(a) }),
    onDragOver: ({ over }) => (over ? t("over", { target: label(over.id, over) }) : t("nowhere")),
    onDragEnd: ({ active: a, over }) =>
      over ? t("dropped", { title: title(a), target: label(over.id, over) }) : t("cancelled", { title: title(a) }),
    onDragCancel: ({ active: a }) => t("cancelled", { title: title(a) }),
  };

  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        stopGuard();
        setActive(null);
      }}
      accessibility={{ announcements, screenReaderInstructions: { draggable: t("instructions") } }}
    >
      {children}
      {mounted &&
        createPortal(
          <DragOverlay dropAnimation={dropAnimation} zIndex={60}>
            {active ? <DragCard task={active} /> : null}
          </DragOverlay>,
          document.body,
        )}
    </DndContext>
  );
}

/** The card that follows the pointer while dragging. */
function DragCard({ task }: { task: TaskView }) {
  return (
    <motion.div
      initial={{ scale: 1, rotate: 0 }}
      animate={{ scale: 1.02, rotate: -1 }}
      transition={{ type: "spring", stiffness: 300, damping: 22 }}
      className="flex h-full min-h-10 cursor-grabbing items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm shadow-lg shadow-foreground/10"
    >
      <span className="size-[14px] shrink-0 rounded-full border-[1.5px] border-muted-foreground/50" />
      <span className="min-w-0 flex-1 truncate">{task.title}</span>
      {task.project && (
        <span className="size-2 shrink-0 rounded-full" style={{ background: projectColor(task.project.color) }} aria-hidden />
      )}
    </motion.div>
  );
}

/**
 * Invisible drag surface over a task row's title area (rendered through `TaskList.renderActions`).
 * Click still opens the task; press-and-move (mouse), long press (touch) or Space (keyboard) drags it.
 */
export function DragSurface({ task, className }: { task: TaskView; className?: string }) {
  const t = useTranslations("week.drag");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: task.id,
    data: { task },
  });

  // Measure the whole row (so the overlay starts exactly over it), activate from the surface.
  const ref = useCallback(
    (el: HTMLElement | null) => {
      setActivatorNodeRef(el);
      setNodeRef(el?.closest<HTMLElement>("[data-task-row]") ?? el);
    },
    [setActivatorNodeRef, setNodeRef],
  );

  return (
    <div
      ref={ref}
      {...attributes}
      {...listeners}
      aria-label={t("handle", { title: task.title })}
      onClick={(e) => {
        // The row's own click handler (select + open details) sits underneath: forward the click.
        e.currentTarget.closest<HTMLElement>("[data-task-row]")?.click();
      }}
      className={cn(
        "absolute inset-y-0 right-0 left-11 cursor-pointer touch-manipulation rounded-r-xl outline-none select-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-ring/50 md:left-8",
        isDragging && "left-0 rounded-xl bg-background/70 md:left-0",
        className,
      )}
    />
  );
}

/** Registers a drop area; `isOver` drives the soft highlight. */
export function useWeekDroppable(target: DropTarget, id: string, label: string, disabled = false) {
  return useDroppable({ id, data: { label, target } satisfies DropData & { target: DropTarget }, disabled });
}
