"use client";

import { CalendarDays, Check, Star } from "lucide-react";
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from "motion/react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import type { MenuContent } from "@/components/item-menu/menu";
import { useItemMenu } from "@/components/item-menu/use-item-menu";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Placement } from "@/lib/tasks/placement";
import { cn } from "@/lib/utils";
import { highlightSegments } from "../lib/highlight";
import type { TaskListCtx, TaskView } from "../lib/model";
import { COARSE_POINTER_QUERY, useMediaQuery } from "../lib/use-media-query";
import { PlacementPicker } from "./placement-picker";
import { TaskCheckbox } from "./task-checkbox";
import { TaskMeta } from "./task-meta";

/** Share of the row width a swipe must travel to complete / reschedule. */
const SWIPE_THRESHOLD = 0.35;
/** Clicks right after a swipe are the end of the gesture, not a tap. */
const CLICK_AFTER_SWIPE_MS = 350;

type SwipeIntent = "complete" | "reschedule" | null;

export type TaskRowProps = {
  task: TaskView;
  ctx: TaskListCtx;
  /** Keyboard selection highlight. */
  selected?: boolean;
  /** Checked and fading out (the list removes it after the animation). */
  completing?: boolean;
  showDate?: boolean;
  showProject?: boolean;
  /** People left out of the meta line. */
  hidePeople?: readonly string[];
  /** Called when the checkbox is toggled (complete or reopen). */
  onToggle: () => void;
  /** Open the detail panel. */
  onOpen: () => void;
  /** Row clicked/focused: make it the keyboard selection. */
  onSelect?: () => void;
  onToggleFocus?: () => void;
  /** Controlled date popover (the list opens it with `D`). */
  datePickerOpen?: boolean;
  onDatePickerOpenChange?: (open: boolean) => void;
  onPlace?: (placement: Placement) => void;
  /** Extra controls at the end of the row (e.g. Leftovers quick moves). */
  actions?: React.ReactNode;
  /** Shown at the end of every row, whatever its status (e.g. "Done 12 Dec" in All tasks). */
  badge?: React.ReactNode;
  /** Lowercased search words to mark in the title (see `searchWords()`). */
  highlight?: readonly string[];
  /** An extra quiet line under the meta line (e.g. where a search hit in the notes). */
  detail?: React.ReactNode;
  /**
   * Touch swipe gestures (touch devices only): right completes, left reschedules (needs `onPlace`).
   * Default true.
   */
  swipeable?: boolean;
  /** Context menu (right-click, hold, Shift F10); `pickDate` shows this row's date picker. See `useTaskMenu()`. */
  menu?: (row: { pickDate?: () => void }) => MenuContent | null;
  /** A hold picks the row up here (the week): the menu opens when it is let go in place. */
  holdDrags?: boolean;
};

/** One task: round checkbox, title, quiet meta line, hover actions; swipe actions on touch devices. */
export function TaskRow({
  task,
  ctx,
  selected,
  completing,
  showDate,
  showProject,
  hidePeople,
  onToggle,
  onOpen,
  onSelect,
  onToggleFocus,
  datePickerOpen = false,
  onDatePickerOpenChange,
  onPlace,
  actions,
  badge,
  highlight,
  detail,
  swipeable = true,
  menu,
  holdDrags,
}: TaskRowProps) {
  const t = useTranslations("tasks");
  const done = task.status === "done" || completing;
  const focused = task.focusDate === ctx.today && task.status === "open";

  // ── Swipe (touch only; motion drag on x with pan-y, so vertical scrolling stays native) ──
  const touch = useMediaQuery(COARSE_POINTER_QUERY);
  const reduceMotion = useReducedMotion();
  const swipe = swipeable && touch && task.status === "open" && !completing;
  const rowRef = useRef<HTMLDivElement>(null);
  const widthRef = useRef(0);
  const intentRef = useRef<SwipeIntent>(null);
  const swipeEndedAt = useRef(0);
  const [intent, setIntent] = useState<SwipeIntent>(null);
  const [dragging, setDragging] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const x = useMotionValue(0);
  const completeOpacity = useTransform(x, [0, 24], [0, 1]);
  const rescheduleOpacity = useTransform(x, [-24, 0], [1, 0]);

  useMotionValueEvent(x, "change", (value) => {
    const limit = (widthRef.current || 1) * SWIPE_THRESHOLD;
    const next: SwipeIntent = value > limit ? "complete" : value < -limit && onPlace ? "reschedule" : null;
    if (next === intentRef.current) return;
    intentRef.current = next;
    setIntent(next);
    // A tiny tick when crossing the threshold (ignored where unsupported).
    if (next) navigator.vibrate?.(10);
  });

  const itemMenu = useItemMenu(
    menu && !completing
      ? () => menu({ pickDate: onPlace && (() => (touch && swipeable ? setRescheduleOpen(true) : onDatePickerOpenChange?.(true))) })
      : undefined,
    { selected, onOpen: onSelect, draggable: holdDrags },
  );

  function onDragStart() {
    widthRef.current = rowRef.current?.offsetWidth ?? 0;
    setDragging(true);
  }

  function onDragEnd(_: unknown, info: PanInfo) {
    swipeEndedAt.current = Date.now();
    const finished = intentRef.current;
    intentRef.current = null;
    setIntent(null);
    // Spring back; the reveal stays underneath until the row has settled.
    void animate(
      x,
      0,
      reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 34, velocity: info.velocity.x },
    ).then(() => setDragging(false));
    if (finished === "complete") onToggle();
    else if (finished === "reschedule") setRescheduleOpen(true);
  }

  return (
    <Popover open={datePickerOpen} onOpenChange={onDatePickerOpenChange}>
      <PopoverAnchor asChild>
        <div className="relative">
          {swipe && dragging && (
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
              <motion.div
                style={{ opacity: completeOpacity }}
                className={cn(
                  "absolute inset-0 flex items-center pl-4 transition-colors",
                  intent === "complete" ? "bg-primary text-primary-foreground" : "bg-primary/25 text-primary",
                )}
              >
                <motion.span
                  animate={{ scale: intent === "complete" ? 1.2 : 0.9 }}
                  transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 600, damping: 18 }}
                  className="flex items-center gap-2 text-sm font-medium"
                >
                  <Check className="size-5" />
                  {t("swipe.complete")}
                </motion.span>
              </motion.div>
              <motion.div
                style={{ opacity: rescheduleOpacity }}
                className={cn(
                  "absolute inset-0 flex items-center justify-end pr-4 transition-colors",
                  intent === "reschedule" ? "bg-chart-3 text-primary-foreground" : "bg-chart-3/25 text-chart-3",
                )}
              >
                <motion.span
                  animate={{ scale: intent === "reschedule" ? 1.2 : 0.9 }}
                  transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 600, damping: 18 }}
                  className="flex items-center gap-2 text-sm font-medium"
                >
                  {t("swipe.reschedule")}
                  <CalendarDays className="size-5" />
                </motion.span>
              </motion.div>
            </div>
          )}
          <motion.div
            ref={rowRef}
            data-task-row={task.id}
            {...itemMenu.props}
            aria-selected={selected}
            role="option"
            drag={swipe ? "x" : false}
            dragDirectionLock
            dragMomentum={false}
            // Without a reschedule action, swiping left only gives a little resistance.
            dragConstraints={onPlace ? undefined : { left: 0 }}
            dragElastic={onPlace ? 1 : 0.15}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            style={{ x }}
            onClickCapture={(e) => {
              if (Date.now() - swipeEndedAt.current < CLICK_AFTER_SWIPE_MS) {
                e.stopPropagation();
                e.preventDefault();
              }
            }}
            onClick={() => {
              onSelect?.();
              onOpen();
            }}
            className={cn(
              "group/row relative flex min-h-11 cursor-pointer items-center gap-1 rounded-xl pr-2 transition-colors md:min-h-10",
              dragging ? "bg-background shadow-sm" : selected ? "bg-accent/70" : "hover:bg-muted/60",
            )}
          >
            <TaskCheckbox
              checked={Boolean(done)}
              onToggle={onToggle}
              label={done ? t("row.reopen") : t("row.complete")}
            />
            <div className="min-w-0 flex-1 py-1.5">
              <div
                className={cn(
                  // Phones wrap long titles to two lines instead of cutting them off.
                  "text-[15px] leading-snug break-words transition-colors duration-300 max-md:line-clamp-2 md:truncate md:text-sm",
                  done && "text-muted-foreground line-through decoration-muted-foreground/50",
                  task.status === "cancelled" && "text-muted-foreground",
                )}
              >
                {highlight?.length
                  ? highlightSegments(task.title, [...highlight]).map((s, i) =>
                      s.hit ? (
                        <mark key={i} className="rounded-sm bg-primary/20 text-inherit">
                          {s.text}
                        </mark>
                      ) : (
                        s.text
                      ),
                    )
                  : task.title}
              </div>
              <TaskMeta task={task} ctx={ctx} showDate={showDate} showProject={showProject} hidePeople={hidePeople} className="mt-0.5" />
              {detail}
              {/* Phones put the badge under the meta so the title keeps the row's width. */}
              {badge && <div className="mt-1 flex md:hidden">{badge}</div>}
            </div>

            {badge && <div className="hidden shrink-0 md:block">{badge}</div>}
            {focused && !onToggleFocus && <Star className="size-3.5 shrink-0 fill-primary text-primary" aria-hidden />}
            {task.status === "open" && !completing && (
              <div className="flex shrink-0 items-center gap-0.5">
                {onPlace && (
                  <button
                    type="button"
                    aria-label={t("row.pickDate")}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDatePickerOpenChange?.(true);
                    }}
                    className="hidden size-8 place-items-center rounded-lg text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 hover:bg-background hover:text-foreground focus-visible:opacity-100 md:grid"
                  >
                    <CalendarDays className="size-4" />
                  </button>
                )}
                {onToggleFocus && (
                  <button
                    type="button"
                    aria-label={focused ? t("row.unfocus") : t("row.focus")}
                    aria-pressed={focused}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFocus();
                    }}
                    className={cn(
                      "grid size-8 place-items-center rounded-lg transition-opacity hover:bg-background focus-visible:opacity-100",
                      focused
                        ? "text-primary"
                        : "hidden text-muted-foreground opacity-0 group-hover/row:opacity-100 hover:text-foreground md:grid",
                    )}
                  >
                    <Star className={cn("size-4", focused && "fill-current")} />
                  </button>
                )}
                {actions && (
                  <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                    {actions}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </div>
      </PopoverAnchor>
      {onPlace && (
        <PopoverContent
          align="end"
          className="w-auto min-w-64"
          onClick={(e) => e.stopPropagation()}
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <PlacementPicker
            task={task}
            ctx={ctx}
            keyHint
            onPick={(p) => {
              onDatePickerOpenChange?.(false);
              onPlace(p);
            }}
          />
        </PopoverContent>
      )}
      {onPlace && swipeable && (
        <Sheet open={rescheduleOpen} onOpenChange={setRescheduleOpen}>
          <SheetContent
            side="bottom"
            onCloseAutoFocus={(e) => e.preventDefault()}
            className="max-h-[88dvh] gap-0 overflow-y-auto rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <SheetHeader className="px-5 pt-5 pb-2">
              <div className="mx-auto -mt-2 mb-2 h-1 w-10 rounded-full bg-muted-foreground/20" aria-hidden />
              <SheetTitle className="truncate pr-8">{t("swipe.sheetTitle", { title: task.title })}</SheetTitle>
              <SheetDescription>{t("swipe.sheetDescription")}</SheetDescription>
            </SheetHeader>
            <PlacementPicker
              task={task}
              ctx={ctx}
              className="px-4 pb-2"
              onPick={(p) => {
                setRescheduleOpen(false);
                onPlace(p);
              }}
            />
          </SheetContent>
        </Sheet>
      )}
    </Popover>
  );
}
