"use client";

import { ChevronLeft, ChevronRight, PanelRightClose, PanelRightOpen } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Shortcut } from "@/components/shortcut";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { QuickAddViewDefaults } from "@/features/quick-add/view-defaults";
import { sumEstimates, TaskListSkeleton, useDuration, useResolvedTasks, type TaskListCtx, type TaskView } from "@/features/tasks";
import { addDaysISO } from "@/lib/dates";
import { useHotkeys } from "@/lib/keyboard/use-hotkeys";
import { cn } from "@/lib/utils";
import { useRegisterViewedWeek } from "../lib/viewed-week";
import { formatWeekRange, WEEK_CAPACITY_DAYS, weekDayInfo, weekHref } from "../lib/week";
import { WEEK_KEYS } from "../shortcuts";
import { CapacityBar, PoolKeeper, useMediaQuery } from "./parts";
import { WeekDnd } from "./week-dnd";
import { DayList, TrayList, UnplannedList, useTrayMatch, type Layout } from "./week-lists";

export type WeekViewProps = {
  weekStart: string;
  /** Start of the week containing today. */
  thisWeekStart: string;
  /** Open tasks scheduled on a day of this week or in its tray. */
  tasks: TaskView[];
  /** Open Inbox tasks (the Unplanned panel). */
  inbox: TaskView[];
  ctx: TaskListCtx;
  capacityMin: number;
};

/** Columns need room for seven readable days; below that, days stack. */
const COLUMNS_QUERY = "(min-width: 1280px)";
const SIDEBAR_QUERY = "(min-width: 1536px)";

export function WeekView({ weekStart, thisWeekStart, tasks, inbox, ctx, capacityMin }: WeekViewProps) {
  const t = useTranslations("week");
  const router = useRouter();
  const duration = useDuration();
  const wide = useMediaQuery(COLUMNS_QUERY);
  const roomy = useMediaQuery(SIDEBAR_QUERY);
  const [showUnplanned, setShowUnplanned] = useState(true);
  useRegisterViewedWeek(weekStart, thisWeekStart);

  const isThisWeek = weekStart === thisWeekStart;
  const weekEnd = addDaysISO(weekStart, 6);
  const days = useMemo(() => weekDayInfo(weekStart, ctx.today), [weekStart, ctx.today]);

  // Server tasks split per place once, so each list gets a stable base array.
  const byPlace = useMemo(() => {
    const map = new Map<string, TaskView[]>();
    for (const task of tasks) {
      const key = task.scheduledDate ?? "tray";
      map.set(key, [...(map.get(key) ?? []), task]);
    }
    return map;
  }, [tasks]);

  // Summary over everything planned in this week (optimistic, so drops update it instantly).
  const trayMatch = useTrayMatch(weekStart);
  const inWeek = useMemo(
    () => (x: TaskView) =>
      x.status === "open" &&
      x.list === "active" &&
      (x.scheduledDate ? x.scheduledDate >= weekStart && x.scheduledDate <= weekEnd : trayMatch(x)),
    [weekStart, weekEnd, trayMatch],
  );
  const planned = useResolvedTasks(tasks, { listId: "week:all", match: inWeek });
  const plannedMin = sumEstimates(planned);
  const weekCapacity = capacityMin * WEEK_CAPACITY_DAYS;

  const go = (start: string) => router.push(weekHref(start, thisWeekStart));
  const prev = addDaysISO(weekStart, -7);
  const next = addDaysISO(weekStart, 7);

  const navigate = (fn: () => void) => () => {
    if (document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"]')) return;
    fn();
  };
  useHotkeys([
    { keys: WEEK_KEYS.previous, handler: navigate(() => go(prev)) },
    { keys: WEEK_KEYS.next, handler: navigate(() => go(next)) },
    { keys: WEEK_KEYS.thisWeek, handler: navigate(() => go(thisWeekStart)) },
    { keys: WEEK_KEYS.thisWeekAlt, handler: navigate(() => go(thisWeekStart)) },
  ]);

  const layout: Layout | null = wide === null ? null : wide ? "columns" : "stack";
  const sidebar = layout === "columns" && Boolean(roomy) && showUnplanned;

  return (
    <div
      className={cn(
        layout === "columns" &&
          "[--week-w:min(110rem,calc(100vw_-_20.5rem))] ml-[calc(50%_-_var(--week-w)/2)] w-(--week-w)",
      )}
    >
      <QuickAddViewDefaults
        defaults={{ placement: isThisWeek ? { kind: "thisWeek" } : { kind: "week", weekStart } }}
      />

      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 space-y-1">
          <p className="text-sm text-muted-foreground">
            {isThisWeek ? t("title") : t("otherWeek")}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{formatWeekRange(weekStart)}</h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-sm text-muted-foreground">
            <span>{t("summary.open", { count: planned.length })}</span>
            {planned.length > 0 && (
              <span className="flex items-center gap-2" title={t("summary.capacityHint")}>
                <span aria-hidden>·</span>
                {plannedMin > 0
                  ? t("summary.planned", { planned: duration(plannedMin), capacity: duration(weekCapacity) })
                  : t("summary.plannedNoEstimate")}
                {plannedMin > 0 && <CapacityBar planned={plannedMin} capacity={weekCapacity} className="w-20" />}
              </span>
            )}
          </div>
        </div>

        <nav aria-label={t("nav.label")} className="flex items-center gap-1">
          <NavButton href={weekHref(prev, thisWeekStart)} label={t("nav.previous")} keys={WEEK_KEYS.previous}>
            <ChevronLeft />
          </NavButton>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="sm" asChild className={cn(isThisWeek && "pointer-events-none opacity-50")}>
                <Link href="/week" aria-disabled={isThisWeek} tabIndex={isThisWeek ? -1 : undefined}>
                  {t("nav.thisWeek")}
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent className="flex items-center gap-2">
              {t("shortcuts.thisWeek")} <Shortcut keys={WEEK_KEYS.thisWeek} />
            </TooltipContent>
          </Tooltip>
          <NavButton href={weekHref(next, thisWeekStart)} label={t("nav.next")} keys={WEEK_KEYS.next}>
            <ChevronRight />
          </NavButton>
          {layout === "columns" && roomy && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="ml-1 text-muted-foreground"
              aria-pressed={showUnplanned}
              aria-label={showUnplanned ? t("unplanned.hide") : t("unplanned.show")}
              title={showUnplanned ? t("unplanned.hide") : t("unplanned.show")}
              onClick={() => setShowUnplanned((v) => !v)}
            >
              {showUnplanned ? <PanelRightClose /> : <PanelRightOpen />}
            </Button>
          )}
        </nav>
      </header>

      <PoolKeeper id="week:inbox-pool" tasks={inbox} />

      {layout === null ? (
        <TaskListSkeleton rows={6} />
      ) : (
        <WeekDnd ctx={ctx}>
          {layout === "columns" ? (
            <div className={cn("grid items-start gap-4", sidebar && "grid-cols-[minmax(0,1fr)_16rem]")}>
              <div className="min-w-0 space-y-3">
                <TrayList weekStart={weekStart} isThisWeek={isThisWeek} tasks={byPlace.get("tray") ?? EMPTY} ctx={ctx} layout="columns" />
                <div
                  className="grid items-stretch gap-2 transition-[grid-template-columns] duration-300"
                  // Past days shrink (empty ones to just their label) so today and the days ahead
                  // get room for their titles; today gets a little extra. A past day with tasks
                  // keeps enough width for a truncated title (7 rem still leaves today room on a
                  // Sunday when the week starts on Monday).
                  style={{
                    gridTemplateColumns: days
                      .map((d) =>
                        d.isPast
                          ? (byPlace.get(d.date)?.length ?? 0) > 0
                            ? "minmax(7rem,0.6fr)"
                            : "minmax(3.75rem,0.3fr)"
                          : d.isToday
                            ? "minmax(0,1.25fr)"
                            : "minmax(0,1fr)",
                      )
                      .join(" "),
                  }}
                >
                  {days.map((day) => (
                    <DayList
                      key={day.date}
                      day={day}
                      tasks={byPlace.get(day.date) ?? EMPTY}
                      ctx={ctx}
                      capacityMin={capacityMin}
                      layout="columns"
                    />
                  ))}
                </div>
              </div>
              {sidebar && (
                <aside className="sticky top-6">
                  <UnplannedList tasks={inbox} ctx={ctx} />
                </aside>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <TrayList weekStart={weekStart} isThisWeek={isThisWeek} tasks={byPlace.get("tray") ?? EMPTY} ctx={ctx} layout="stack" />
              {/* On phones, empty past days are just noise above today. */}
              {days
                .filter((day) => !day.isPast || (byPlace.get(day.date)?.length ?? 0) > 0)
                .map((day) => (
                  <DayList
                    key={day.date}
                    day={day}
                    tasks={byPlace.get(day.date) ?? EMPTY}
                    ctx={ctx}
                    capacityMin={capacityMin}
                    layout="stack"
                  />
                ))}
            </div>
          )}
        </WeekDnd>
      )}
    </div>
  );
}

const EMPTY: TaskView[] = [];

function NavButton({
  href,
  label,
  keys,
  children,
}: {
  href: string;
  label: string;
  keys: string;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" asChild>
          <Link href={href} aria-label={label}>
            {children}
          </Link>
        </Button>
      </TooltipTrigger>
      <TooltipContent className="flex items-center gap-2">
        {label} <Shortcut keys={keys} />
      </TooltipContent>
    </Tooltip>
  );
}
