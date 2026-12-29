"use client";

import { format, parseISO } from "date-fns";
import { CalendarArrowRight, ChevronRight, Cloud, Hourglass, ListPlus, Sparkles, Star, Sun } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { useAiAvailable } from "@/components/ai/use-ai-available";
import { useFocusMode } from "@/components/shell/focus-mode";
import { Button } from "@/components/ui/button";
import { TodayTimeline } from "@/features/week/today-timeline";
import { offersSmaller } from "@/lib/tasks/carry";
import { cn } from "@/lib/utils";
import { ListSection } from "../components/list-section";
import { useDuration } from "../components/task-meta";
import { TaskList, useResolvedTasks } from "../components/task-list";
import { sumEstimates, type TaskListCtx, type TaskView } from "../lib/model";
import { useTaskActions } from "../use-task-actions";
import { taskDetail } from "../use-task-detail";
import { WelcomeCard } from "./welcome-card";

export type TodayViewProps = {
  today: TaskView[];
  leftovers: TaskView[];
  done: TaskView[];
  ctx: TaskListCtx;
  capacityMin: number;
  /** The user's timezone setting, for the timeline's "now" line. */
  timeZone?: string;
  /** The routines feature's card (server component), rendered at the top. */
  routineCard?: React.ReactNode;
};

export function TodayView({ today, leftovers, done, ctx, capacityMin, timeZone, routineCard }: TodayViewProps) {
  const t = useTranslations("tasks.today");
  const actions = useTaskActions(ctx);
  const duration = useDuration();
  const [showDone, setShowDone] = useState(false);
  const focusMode = useFocusMode();
  const tShell = useTranslations("shell.focusMode");
  const day = ctx.today;

  const isToday = useCallback(
    (x: TaskView) => x.status === "open" && x.list === "active" && x.scheduledDate === day,
    [day],
  );
  const isFocus = useCallback((x: TaskView) => isToday(x) && x.focusDate === day, [isToday, day]);
  const isRest = useCallback((x: TaskView) => isToday(x) && x.focusDate !== day, [isToday, day]);
  const isLeftover = useCallback(
    (x: TaskView) => x.status === "open" && x.list === "active" && Boolean(x.scheduledDate && x.scheduledDate < day),
    [day],
  );
  const isDone = useCallback((x: TaskView) => x.status === "done", []);

  const open = useResolvedTasks(today, { listId: "today:all", match: isToday });
  const finished = useResolvedTasks(done, { listId: "today:done-all", match: isDone, sort: "none" });
  const left = useResolvedTasks(leftovers, { listId: "today:leftovers-all", match: isLeftover });
  const focusCount = open.filter((x) => x.focusDate === day).length;

  const total = open.length + finished.length;
  const planned = sumEstimates(open);
  const overCapacity = planned > capacityMin;
  const dayDone = open.length === 0 && finished.length > 0;

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{format(parseISO(day), "EEEE, d MMMM")}</h1>
          <p className="text-sm text-muted-foreground">
            {total === 0 ? t("subtitleEmpty") : t("progress", { done: finished.length, total })}
          </p>
        </div>
        {total > 0 && (
          <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
            <motion.div
              className="h-full rounded-full bg-primary/70"
              initial={false}
              animate={{ width: `${(finished.length / total) * 100}%` }}
              transition={{ type: "spring", stiffness: 120, damping: 24 }}
            />
          </div>
        )}
      </header>

      {/* First: a brand-new account sees how Pebble works before any routine or check-in card. */}
      {total === 0 && left.length === 0 && <WelcomeCard />}

      <div className="space-y-3 empty:hidden focus-mode:hidden">{routineCard}</div>

      <AnimatePresence>
        {dayDone && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className="flex items-center gap-4 rounded-2xl bg-accent/60 px-5 py-4 text-accent-foreground"
          >
            <motion.div
              initial={{ rotate: -30, scale: 0.6 }}
              animate={{ rotate: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 160, damping: 12, delay: 0.15 }}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-background/70"
            >
              <Sun className="size-5 text-primary" />
            </motion.div>
            <div>
              <p className="font-medium">{t("dayDoneTitle")}</p>
              <p className="text-sm opacity-80">{t("dayDoneLine")}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {open.length > 0 && (
        <ListSection
          title={t("focus")}
          icon={<Star className="size-3.5" />}
          count={focusCount}
          hint={focusCount === 0 && open.length > 0 ? t.rich("focusHint", { key: (key) => <span className="max-md:hidden">{key}</span> }) : undefined}
        >
          <TaskList id="today:focus" tasks={today} ctx={ctx} match={isFocus} showDate={false} aria-label={t("focus")} />
        </ListSection>
      )}

      {focusMode && focusCount > 0 ? (
        open.length > focusCount && (
          <p className="px-3 text-sm text-muted-foreground">{tShell("moreToday", { count: open.length - focusCount })}</p>
        )
      ) : (
      <ListSection title={t("rest")} icon={<Sun className="size-3.5" />}>
        <TaskList
          id="today:rest"
          tasks={today}
          ctx={ctx}
          match={isRest}
          showDate={false}
          addPlacement={{ kind: "today" }}
          aria-label={t("rest")}
          emptyState={
            open.length === 0 && !dayDone ? (
              <p className="px-3 py-2 text-sm text-muted-foreground">{t("empty")}</p>
            ) : undefined
          }
        />
        {overCapacity && (
          <p className="flex items-start gap-2 focus-mode:hidden rounded-xl bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
            <Hourglass className="mt-0.5 size-4 shrink-0" />
            {t("capacity", { planned: duration(planned), capacity: duration(capacityMin) })}
          </p>
        )}
      </ListSection>
      )}

      <div className="empty:hidden focus-mode:hidden">
        <TodayTimeline tasks={open} ctx={ctx} timeZone={timeZone} />
      </div>

      {left.length > 0 && !focusMode && (
        <ListSection
          title={t("leftovers")}
          count={left.length}
          hint={t("leftoversHint")}
          action={
            <Button variant="ghost" size="sm" onClick={() => void actions.moveMany(left, { kind: "today" })}>
              <Sun /> {t("moveAllToday")}
            </Button>
          }
        >
          <TaskList
            id="today:leftovers"
            tasks={leftovers}
            ctx={ctx}
            match={isLeftover}
            focusToggle={false}
            aria-label={t("leftovers")}
            renderActions={(task) => <LeftoverActions task={task} ctx={ctx} />}
            renderDetail={(task) => (offersSmaller(task, day) ? <MakeItSmaller task={task} ctx={ctx} /> : null)}
          />
        </ListSection>
      )}

      {finished.length > 0 && !focusMode && (
        <ListSection
          title={
            <button
              type="button"
              onClick={() => setShowDone((v) => !v)}
              aria-expanded={showDone}
              className="flex items-center gap-1.5 rounded-md hover:text-foreground"
            >
              <ChevronRight className={cn("size-3.5 transition-transform", showDone && "rotate-90")} />
              {t("done")}
            </button>
          }
          count={finished.length}
        >
          {showDone && (
            <TaskList
              id="today:done"
              tasks={done}
              ctx={ctx}
              match={isDone}
              sort="none"
              sortable={false}
              focusToggle={false}
              aria-label={t("done")}
            />
          )}
        </ListSection>
      )}
    </div>
  );
}

function LeftoverActions({ task, ctx }: { task: TaskView; ctx: TaskListCtx }) {
  const t = useTranslations("tasks");
  const actions = useTaskActions(ctx);
  const items = [
    { kind: "today", icon: Sun, label: t("place.today") },
    { kind: "tomorrow", icon: CalendarArrowRight, label: t("place.tomorrow") },
    { kind: "someday", icon: Cloud, label: t("place.someday") },
  ] as const;
  return (
    <>
      {items.map(({ kind, icon: Icon, label }) => (
        <Button
          key={kind}
          variant="ghost"
          size="sm"
          aria-label={label}
          title={label}
          onClick={() => void actions.move(task, { kind })}
          className="h-9 px-2 text-muted-foreground md:h-7"
        >
          <Icon />
          <span className="hidden lg:inline">{label}</span>
        </Button>
      ))}
    </>
  );
}

/**
 * A leftover that is back for the third time quietly offers to shrink it: steps (Pebble suggests
 * them when a key is saved, else you add the first one) or a rest in Someday. Never a warning.
 */
function MakeItSmaller({ task, ctx }: { task: TaskView; ctx: TaskListCtx }) {
  const t = useTranslations("tasks");
  const actions = useTaskActions(ctx);
  const ai = useAiAvailable();
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground" onClick={(e) => e.stopPropagation()}>
      <span className="mr-0.5">{t("today.smaller")}</span>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs font-normal max-md:h-9"
        onClick={() => taskDetail.open(task.id, ai ? "suggestSteps" : "steps")}
      >
        {ai ? <Sparkles className="text-primary" /> : <ListPlus />}
        {ai ? t("detail.suggestSteps") : t("today.firstStep")}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs font-normal max-md:h-9"
        onClick={() => void actions.move(task, { kind: "someday" })}
      >
        <Cloud />
        {t("place.someday")}
      </Button>
    </div>
  );
}
