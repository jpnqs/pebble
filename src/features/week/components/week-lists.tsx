"use client";

/**
 * The week's task lists (one per day, the tray, the unplanned Inbox), each a drop area wrapping a
 * regular `TaskList`, in two shapes: compact columns for wide screens, stacked sections for phones.
 */
import { useDndContext } from "@dnd-kit/core";
import { format, parseISO } from "date-fns";
import { CalendarDays, CalendarRange, Inbox } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  PlacementPicker,
  sumEstimates,
  TaskList,
  useDuration,
  useResolvedTasks,
  useTaskActions,
  type TaskListCtx,
  type TaskView,
} from "@/features/tasks";
import { cn } from "@/lib/utils";
import { lightestDayAhead, loadAfterDrop, loadsWithout } from "../lib/drag-hint";
import { dropId, type WeekDayInfo } from "../lib/week";
import { CapacityBar, COMPACT_LIST, COMPACT_PAST_LIST, dropHighlight } from "./parts";
import { DragSurface, useWeekDroppable } from "./week-dnd";

export type Layout = "columns" | "stack";

const openActive = (x: TaskView) => x.status === "open" && x.list === "active";

/** Server tasks of one place (stable per render of the week) plus the membership rule. */
function useDayMatch(date: string) {
  return useCallback((x: TaskView) => openActive(x) && x.scheduledDate === date, [date]);
}

export function useTrayMatch(weekStart: string) {
  return useCallback((x: TaskView) => openActive(x) && !x.scheduledDate && x.scheduledWeek === weekStart, [weekStart]);
}

export const isUnplanned = (x: TaskView) => x.status === "open" && x.list === "inbox";

/** Row extras: the drag surface, plus a placement picker button on phones (no hover there). */
function rowActions(layout: Layout, ctx: TaskListCtx) {
  return function renderRowActions(task: TaskView) {
    if (layout === "columns") return <DragSurface task={task} />;
    return (
      <>
        <DragSurface task={task} className="right-12 md:right-10" />
        <MoveButton task={task} ctx={ctx} />
      </>
    );
  };
}

function MoveButton({ task, ctx }: { task: TaskView; ctx: TaskListCtx }) {
  const t = useTranslations("week");
  const actions = useTaskActions(ctx);
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={t("move")}
        className="grid size-10 place-items-center rounded-lg text-muted-foreground hover:bg-background hover:text-foreground md:hidden"
      >
        <CalendarDays className="size-4" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto min-w-64" onCloseAutoFocus={(e) => e.preventDefault()}>
        <PlacementPicker
          task={task}
          ctx={ctx}
          onPick={(p) => {
            setOpen(false);
            void actions.move(task, p);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

// ── Day ──────────────────────────────────────────────────────────────────────

/** What a day needs to know about the whole week for the drag hint. */
export type WeekLoad = { days: WeekDayInfo[]; planned: TaskView[] };

/**
 * While a task is dragged: how full this day would get with it, and whether this is the lightest
 * day ahead (both null when nothing is being dragged).
 */
function useDragHint(day: WeekDayInfo, week: WeekLoad) {
  const { active } = useDndContext();
  const dragged = (active?.data.current?.task as TaskView | undefined) ?? null;
  return useMemo(() => {
    if (!dragged || day.isPast) return null;
    const loads = loadsWithout(week.planned, dragged);
    return {
      after: loadAfterDrop(loads, day.date, dragged),
      lightest: lightestDayAhead(week.days, loads) === day.date && dragged.scheduledDate !== day.date,
    };
  }, [dragged, day, week]);
}

export function DayList({
  day,
  tasks,
  ctx,
  capacityMin,
  layout,
  week,
}: {
  day: WeekDayInfo;
  /** This day's tasks from the server (others join through the match rule). */
  tasks: TaskView[];
  ctx: TaskListCtx;
  capacityMin: number;
  layout: Layout;
  week: WeekLoad;
}) {
  const t = useTranslations("week");
  const duration = useDuration();
  const match = useDayMatch(day.date);
  const listId = `week:day:${day.date}`;
  const items = useResolvedTasks(tasks, { listId: `${listId}:sum`, match });
  const planned = sumEstimates(items);
  const over = planned > capacityMin;
  const date = parseISO(day.date);
  const fullLabel = format(date, "EEEE, d MMMM");
  const { setNodeRef, isOver } = useWeekDroppable({ kind: "day", date: day.date }, dropId({ kind: "day", date: day.date }), fullLabel, day.isPast);
  const renderActions = useMemo(() => rowActions(layout, ctx), [layout, ctx]);
  const hint = useDragHint(day, week);
  const showAfter = hint !== null && isOver;
  const lightest = hint?.lightest === true && !isOver;

  const estimate = showAfter ? (
    <span className={cn("font-medium text-foreground tabular-nums", hint.after > capacityMin && "text-chart-2")} aria-live="polite">
      {t("day.estimate", { planned: duration(hint.after), capacity: duration(capacityMin) })}
    </span>
  ) : lightest ? (
    <span className="font-medium text-primary">{t("drag.lightest")}</span>
  ) : (
    planned > 0 && (
      <span className={cn("tabular-nums", over && "text-chart-2")} title={over ? t("day.over") : undefined}>
        {t("day.estimate", { planned: duration(planned), capacity: duration(capacityMin) })}
      </span>
    )
  );

  const list = (
    <TaskList
      id={listId}
      tasks={tasks}
      ctx={ctx}
      match={match}
      showDate={false}
      focusToggle={false}
      addPlacement={day.isPast ? undefined : { kind: "date", date: day.date }}
      addLabel={layout === "columns" ? t("day.add") : t("day.addTo", { day: format(date, "EEEE") })}
      renderActions={renderActions}
          holdDrags
      aria-label={fullLabel}
      className={layout === "columns" ? (day.isPast ? COMPACT_PAST_LIST : COMPACT_LIST) : undefined}
    />
  );

  if (layout === "columns") {
    return (
      <section
        ref={setNodeRef}
        aria-label={fullLabel}
        className={cn(
          "flex min-w-0 flex-col rounded-2xl border p-1 transition-[background-color,box-shadow] duration-200",
          day.isToday ? "border-primary/25 bg-accent/35" : "border-border/70 bg-card/40",
          day.isPast && "opacity-60 saturate-50 hover:opacity-90",
          dropHighlight(isOver),
          lightest && "border-primary/40 border-dashed",
        )}
      >
        <header className="space-y-1.5 px-2 pt-2 pb-2">
          <div className="flex items-baseline justify-between gap-1">
            <span
              className={cn(
                "text-xs font-medium tracking-wide uppercase",
                day.isToday ? "text-primary" : "text-muted-foreground",
              )}
            >
              {day.isToday ? t("day.today") : format(date, "EEE")}
            </span>
            <span className={cn("text-lg leading-none font-semibold tabular-nums", day.isToday && "text-primary")}>
              {format(date, "d")}
            </span>
          </div>
          <div className="flex min-h-4 items-center text-[11px] text-muted-foreground">{estimate}</div>
          <CapacityBar planned={showAfter ? hint.after : planned} capacity={capacityMin} />
        </header>
        <div className="min-h-24 flex-1">{list}</div>
      </section>
    );
  }

  return (
    <section
      ref={setNodeRef}
      aria-label={fullLabel}
      className={cn(
        "rounded-2xl transition-[background-color,box-shadow] duration-200",
        dropHighlight(isOver),
        lightest && "ring-1 ring-primary/25",
      )}
    >
      <header
        className={cn(
          "sticky top-14 z-10 -mx-1 flex items-center gap-2 bg-background/90 px-2 py-2 backdrop-blur md:top-0",
          day.isPast && "text-muted-foreground",
        )}
      >
        <h2 className={cn("text-sm font-semibold", day.isToday && "text-primary")}>{format(date, "EEEE")}</h2>
        <span className="text-sm text-muted-foreground">{format(date, "d MMM")}</span>
        {day.isToday && (
          <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
            {t("day.today")}
          </span>
        )}
        <span className="ml-auto text-xs text-muted-foreground">{estimate}</span>
      </header>
      {(planned > 0 || showAfter) && (
        <CapacityBar planned={showAfter ? hint.after : planned} capacity={capacityMin} className="mx-1 mb-1" />
      )}
      <div className={cn(day.isPast && "opacity-70")}>{list}</div>
    </section>
  );
}

// ── Tray ─────────────────────────────────────────────────────────────────────

export function TrayList({
  weekStart,
  isThisWeek,
  tasks,
  ctx,
  layout,
}: {
  weekStart: string;
  isThisWeek: boolean;
  tasks: TaskView[];
  ctx: TaskListCtx;
  layout: Layout;
}) {
  const t = useTranslations("week.tray");
  const match = useTrayMatch(weekStart);
  const items = useResolvedTasks(tasks, { listId: "week:tray:count", match });
  const title = isThisWeek ? t("title") : t("titleOther");
  const { setNodeRef, isOver } = useWeekDroppable({ kind: "week", weekStart }, dropId({ kind: "week", weekStart }), title);
  const renderActions = useMemo(() => rowActions(layout, ctx), [layout, ctx]);

  return (
    <section
      ref={setNodeRef}
      aria-label={title}
      className={cn(
        "rounded-2xl border border-dashed border-border p-2 transition-[background-color,box-shadow] duration-200",
        dropHighlight(isOver),
      )}
    >
      <div className="flex min-h-8 items-center gap-2 px-2">
        <h2 className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
          <CalendarRange className="size-3.5" />
          {title}
          {items.length > 0 && <span className="text-xs font-normal tabular-nums">{items.length}</span>}
        </h2>
        {items.length > 0 && layout === "columns" && (
          <span className="ml-auto hidden text-xs text-muted-foreground/80 xl:inline">{t("hint")}</span>
        )}
      </div>
      <TaskList
        id="week:tray"
        tasks={tasks}
        ctx={ctx}
        match={match}
        showDate={false}
        focusToggle={false}
        addPlacement={{ kind: "week", weekStart }}
        renderActions={renderActions}
          holdDrags
        aria-label={title}
        emptyState={<p className="px-3 py-1.5 text-sm text-muted-foreground/80">{t("empty")}</p>}
        className={cn(
          layout === "columns" &&
            cn(
              COMPACT_LIST,
              "[&_[role=listbox]]:grid [&_[role=listbox]]:grid-cols-3 [&_[role=listbox]]:gap-x-2 2xl:[&_[role=listbox]]:grid-cols-4",
            ),
        )}
      />
    </section>
  );
}

// ── Unplanned (Inbox) ────────────────────────────────────────────────────────

export function UnplannedList({ tasks, ctx }: { tasks: TaskView[]; ctx: TaskListCtx }) {
  const t = useTranslations("week.unplanned");
  const items = useResolvedTasks(tasks, { listId: "week:inbox:count", match: isUnplanned });
  const { setNodeRef, isOver } = useWeekDroppable({ kind: "inbox" }, dropId({ kind: "inbox" }), t("title"));
  const renderActions = useMemo(() => rowActions("columns", ctx), [ctx]);

  return (
    <section
      ref={setNodeRef}
      aria-label={t("title")}
      className={cn(
        "flex max-h-[calc(100dvh-5rem)] flex-col rounded-2xl border border-border/70 bg-card/40 p-1 transition-[background-color,box-shadow] duration-200",
        dropHighlight(isOver),
      )}
    >
      <header className="px-2 pt-2 pb-1">
        <h2 className="flex items-center gap-1.5 text-sm font-medium">
          <Inbox className="size-3.5 text-muted-foreground" />
          {t("title")}
          {items.length > 0 && <span className="text-xs font-normal text-muted-foreground tabular-nums">{items.length}</span>}
        </h2>
        <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <TaskList
          id="week:inbox"
          tasks={tasks}
          ctx={ctx}
          match={isUnplanned}
          focusToggle={false}
          addPlacement={{ kind: "inbox" }}
          renderActions={renderActions}
          holdDrags
          aria-label={t("title")}
          emptyState={<p className="px-3 py-1.5 text-sm text-muted-foreground/80">{t("empty")}</p>}
          className={COMPACT_LIST}
        />
      </div>
    </section>
  );
}
