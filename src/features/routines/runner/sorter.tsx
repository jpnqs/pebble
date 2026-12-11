"use client";

import { ArrowDown, ArrowRight, Check } from "lucide-react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform, type PanInfo } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { TaskMeta, type TaskView } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { currentItem } from "../lib/pool";
import { useRunner, useStepKeys, useStepValue } from "./context";
import { Counter, FocusCard, OptionButton } from "./ui";

export type SortOption = {
  /** Keyboard key (matched case-insensitively), also shown as the hint. */
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  run: (task: TaskView, helpers: { leave: () => void }) => unknown;
};

/** Swipe mode: the card is dragged right (→) for one choice and left (←) for the other. */
export type SwipeChoices = { left: SortOption; right: SortOption };

/**
 * One item at a time: the item, its choices with key hints, and "leave for now" (→, or ↓ when swiping).
 * With `swipe`, the item is a card you can fling right or left (Tinder style); the other options stay as buttons.
 * The item list is live, so a moved/completed/deleted task leaves on its own and the next one slides in.
 */
export function Sorter({
  id,
  items,
  options,
  footer,
  columns = 2,
  swipe,
}: {
  /** Unique per step: remembers which items were left for later (survives pause/resume). */
  id: string;
  items: TaskView[];
  options: SortOption[];
  /** Bulk actions shown under the choices. */
  footer?: React.ReactNode;
  columns?: 2 | 3 | 4;
  swipe?: SwipeChoices;
}) {
  const t = useTranslations("routines.runner");
  const { ctx, next } = useRunner();
  const [left, setLeft] = useStepValue<string[]>(`left:${id}`, []);
  const { current, remaining } = currentItem(items, left);
  const upNext = swipe ? items.filter((x) => !left.includes(x.id))[1] : undefined;
  // Which way the current card leaves: -1 left, 1 right, 0 (left for now) fades up.
  const [direction, setDirection] = useState(0);
  const handledAll = items.length === 0;
  const startedWith = useRef(items.length);

  // Everything got a place: move on by itself after a short, satisfying beat.
  useEffect(() => {
    if (!handledAll || startedWith.current === 0) return;
    const timer = setTimeout(next, 900);
    return () => clearTimeout(timer);
  }, [handledAll, next]);

  const leave = () => {
    if (!current) return;
    setDirection(0);
    setLeft([...left, current.id]);
  };
  const decide = (side: "left" | "right") => {
    if (!current || !swipe) return;
    const id = current.id;
    setDirection(side === "right" ? 1 : -1);
    // A choice that only moves past the card still flies it off to its side.
    void swipe[side].run(current, { leave: () => setLeft([...left, id]) });
  };

  useStepKeys((e, typing) => {
    if (typing || !current) return false;
    if (swipe && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      decide(e.key === "ArrowRight" ? "right" : "left");
      return true;
    }
    if (e.key === (swipe ? "ArrowDown" : "ArrowRight")) {
      leave();
      return true;
    }
    const option = options.find((o) => o.key.toLowerCase() === e.key.toLowerCase());
    if (!option || e.shiftKey) return false;
    void option.run(current, { leave });
    return true;
  });

  if (swipe) {
    return (
      <div className="space-y-5">
        {current ? (
          <div className="grid pb-4">
            <AnimatePresence initial={false} custom={direction}>
              {upNext && <SwipeCard key={upNext.id} task={upNext} ctx={ctx} choices={swipe} top={false} />}
              <SwipeCard key={current.id} task={current} ctx={ctx} choices={swipe} top onDecide={decide} />
            </AnimatePresence>
          </div>
        ) : (
          <AllSorted handledAll={handledAll} />
        )}
        {current && (
          <>
            <Counter>{t("toGo", { count: remaining })}</Counter>
            <div className="flex items-center justify-center gap-6">
              <SwipeButton side="left" option={swipe.left} onClick={() => decide("left")} />
              <SwipeButton side="right" option={swipe.right} onClick={() => decide("right")} />
            </div>
            <p className="text-center text-xs text-muted-foreground">
              {t("swipeHint", { left: swipe.left.label, right: swipe.right.label })}{" "}
              <span className="hidden md:inline">{t("swipeKeys")}</span>
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {options.map((o) => (
                <OptionButton key={o.key} tone="quiet" keyHint={o.key.toUpperCase()} icon={o.icon} onClick={() => void o.run(current, { leave })}>
                  {o.label}
                </OptionButton>
              ))}
              <OptionButton tone="quiet" icon={ArrowDown} keyHint="↓" onClick={leave}>
                {t("leave")}
              </OptionButton>
              {footer}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <AnimatePresence mode="wait" initial={false}>
        {current ? (
          <FocusCard key={current.id} className="space-y-1 text-center">
            <p className="text-lg font-medium text-balance">{current.title}</p>
            <TaskMeta task={current} ctx={ctx} className="justify-center" />
          </FocusCard>
        ) : (
          <AllSorted key="empty" handledAll={handledAll} />
        )}
      </AnimatePresence>

      {current && (
        <>
          <Counter>{t("toGo", { count: remaining })}</Counter>
          <div
            className={cn(
              "grid grid-cols-2 gap-2",
              columns === 3 && "sm:grid-cols-3",
              columns === 4 && "sm:grid-cols-4",
            )}
          >
            {options.map((o) => (
              <OptionButton key={o.key} keyHint={o.key.toUpperCase()} icon={o.icon} onClick={() => void o.run(current, { leave })}>
                {o.label}
              </OptionButton>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <OptionButton tone="quiet" icon={ArrowRight} keyHint="→" onClick={leave}>
              {t("leave")}
            </OptionButton>
            {footer}
          </div>
        </>
      )}
    </div>
  );
}

function AllSorted({ handledAll }: { handledAll: boolean }) {
  const t = useTranslations("routines.runner");
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-3 py-6 text-center"
    >
      <span className="grid size-12 place-items-center rounded-full bg-accent text-primary">
        <Check className="size-6" />
      </span>
      <p className="text-muted-foreground">{handledAll ? t("allSorted") : t("sortedSome")}</p>
    </motion.div>
  );
}

/** How far (px) or how fast (px/s) a drag has to go to count as a swipe. */
const SWIPE_DISTANCE = 110;
const SWIPE_VELOCITY = 600;

const cardExit = {
  exit: (direction: number) =>
    direction === 0
      ? { opacity: 0, y: -12, transition: { duration: 0.2 } }
      : { x: direction * 520, rotate: direction * 22, opacity: 0, transition: { duration: 0.35, ease: [0.4, 0, 0.6, 1] as const } },
};

/** A task card in the deck; only the top one drags. The one below peeks out, smaller. */
function SwipeCard({
  task,
  ctx,
  choices,
  top,
  onDecide,
}: {
  task: TaskView;
  ctx: React.ComponentProps<typeof TaskMeta>["ctx"];
  choices: SwipeChoices;
  top: boolean;
  onDecide?: (side: "left" | "right") => void;
}) {
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-240, 240], reduced ? [0, 0] : [-14, 14]);
  const rightStamp = useTransform(x, [24, SWIPE_DISTANCE], [0, 1]);
  const leftStamp = useTransform(x, [-SWIPE_DISTANCE, -24], [1, 0]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const swipe = info.offset.x + info.velocity.x * 0.15;
    if (info.offset.x > SWIPE_DISTANCE || (info.velocity.x > SWIPE_VELOCITY && swipe > 40)) onDecide?.("right");
    else if (info.offset.x < -SWIPE_DISTANCE || (info.velocity.x < -SWIPE_VELOCITY && swipe < -40)) onDecide?.("left");
  };

  const Right = choices.right.icon;
  const Left = choices.left.icon;
  return (
    <motion.div
      custom={0}
      variants={cardExit}
      initial={top ? { opacity: 0, scale: 0.94, y: 14 } : { opacity: 0, scale: 0.9, y: 22 }}
      animate={top ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0.8, scale: 0.94, y: 18 }}
      exit="exit"
      transition={{ type: "spring", stiffness: 380, damping: 32 }}
      style={top ? { x, rotate, zIndex: 1 } : { zIndex: 0 }}
      drag={top ? "x" : false}
      dragSnapToOrigin
      dragElastic={0.9}
      onDragEnd={onDragEnd}
      whileDrag={{ scale: 1.02, cursor: "grabbing" }}
      className={cn(
        "relative col-start-1 row-start-1 min-h-36 rounded-3xl border border-border/60 bg-card px-6 py-8 text-center shadow-lg shadow-black/[0.06] select-none",
        top ? "cursor-grab touch-pan-y" : "pointer-events-none",
      )}
      aria-hidden={!top}
    >
      {top && (
        <>
          <motion.span
            style={{ opacity: rightStamp }}
            className="absolute top-3 left-3 flex -rotate-6 items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
          >
            <Right className="size-3.5" /> {choices.right.label}
          </motion.span>
          <motion.span
            style={{ opacity: leftStamp }}
            className="absolute top-3 right-3 flex rotate-6 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-foreground"
          >
            <Left className="size-3.5" /> {choices.left.label}
          </motion.span>
        </>
      )}
      <div className="flex min-h-20 flex-col items-center justify-center gap-2">
        <p className="text-xl font-medium text-balance">{task.title}</p>
        <TaskMeta task={task} ctx={ctx} className="justify-center" />
      </div>
    </motion.div>
  );
}

/** The big round "later" / "today" buttons under the deck. */
function SwipeButton({ side, option, onClick }: { side: "left" | "right"; option: SortOption; onClick: () => void }) {
  const Icon = option.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "lift group flex flex-col items-center gap-1.5 rounded-2xl px-2 py-1 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
        side === "right" ? "text-primary" : "text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "grid size-14 place-items-center rounded-full border shadow-sm transition-transform group-active:scale-95",
          side === "right" ? "border-primary/30 bg-primary text-primary-foreground" : "border-border bg-card text-foreground",
        )}
      >
        <Icon className="size-6" />
      </span>
      <span className="flex items-center gap-1">
        {side === "left" && <kbd className="hidden text-[0.7rem] text-muted-foreground md:inline">←</kbd>}
        {option.label}
        {side === "right" && <kbd className="hidden text-[0.7rem] text-muted-foreground md:inline">→</kbd>}
      </span>
    </button>
  );
}
