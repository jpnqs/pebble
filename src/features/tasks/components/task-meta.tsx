"use client";

import { CalendarDays, Clock, Flag, Hourglass, ListChecks, Repeat, Timer, User } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { addDaysISO, formatDay, weekStartOf } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { shortTime, splitMinutes, type TaskListCtx, type TaskView } from "../lib/model";
import { describeRecurrence, recurrencePresetOf } from "../lib/occurrence";
import { projectColor } from "../lib/project-color";

/**
 * Localised relative day label ("Today", "Tomorrow", "Fri, 11 Dec"). With `inline`, the relative
 * words are lower case for use inside a sentence ("Due today", "Done yesterday").
 */
export function useDayLabel(today: string, { inline = false }: { inline?: boolean } = {}) {
  const t = useTranslations("tasks");
  return useCallback(
    (day: string) =>
      formatDay(
        day,
        today,
        inline
          ? { today: t("dayInline.today"), tomorrow: t("dayInline.tomorrow"), yesterday: t("dayInline.yesterday") }
          : { today: t("day.today"), tomorrow: t("day.tomorrow"), yesterday: t("day.yesterday") },
      ),
    [t, today, inline],
  );
}

/** "1h 30m" style duration. */
export function useDuration() {
  const t = useTranslations("tasks.duration");
  return useCallback(
    (min: number) => {
      const { h, m } = splitMinutes(min);
      if (h && m) return t("hm", { h, m });
      if (h) return t("h", { h });
      return t("m", { m });
    },
    [t],
  );
}

export const PRIORITY_COLOR = ["", "text-chart-3", "text-chart-2", "text-destructive"] as const;

function Chip({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      {children}
    </span>
  );
}

/** Localised label of a task's repeat rule ("Weekly", or the rule's summary for custom rules). */
export function useRecurrenceLabel() {
  const t = useTranslations("tasks.repeat");
  return useCallback(
    (rule: string | null | undefined) => {
      const preset = recurrencePresetOf(rule);
      if (preset === "none") return null;
      return preset === "custom" ? describeRecurrence(rule!) : t(preset);
    },
    [t],
  );
}

/** The quiet second line of a task row: project, date, time, estimate, people, subtasks, priority. */
export function TaskMeta({
  task,
  ctx,
  showDate = true,
  showProject = true,
  hidePeople,
  hidePriority,
  className,
}: {
  task: TaskView;
  ctx: TaskListCtx;
  showDate?: boolean;
  showProject?: boolean;
  /** People not to list (e.g. the person whose group the row is in). */
  hidePeople?: readonly string[];
  /** The priority is shown elsewhere (board cards put it before the title). */
  hidePriority?: boolean;
  className?: string;
}) {
  const t = useTranslations("tasks");
  const dayLabel = useDayLabel(ctx.today);
  const inlineDay = useDayLabel(ctx.today, { inline: true });
  const duration = useDuration();
  const recurrenceLabel = useRecurrenceLabel();
  const repeatLabel = recurrenceLabel(task.recurrence);
  const time = shortTime(task.scheduledTime);
  const showScheduled = showDate && task.scheduledDate && task.scheduledDate !== ctx.today;
  const overdue = task.scheduledDate && task.scheduledDate < ctx.today && task.status === "open";
  const dueSoon = task.dueDate && task.dueDate <= ctx.today && task.status === "open";
  const people = hidePeople?.length ? task.people.filter((p) => !hidePeople.includes(p.id)) : task.people;
  const waiting = people.filter((p) => p.role === "waiting_on");
  const related = people.filter((p) => p.role !== "waiting_on");

  const thisWeek = weekStartOf(ctx.today, ctx.weekStartsOn);
  const weekLabel = (week: string) =>
    week === thisWeek
      ? t("meta.thisWeek")
      : week === addDaysISO(thisWeek, 7)
        ? t("meta.nextWeek")
        : t("meta.week", { day: inlineDay(week) });

  const chips = [
    showProject && task.project && (
      <Chip key="project" className="max-w-40">
        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: projectColor(task.project.color) }} />
        <span className="truncate">{task.project.name}</span>
      </Chip>
    ),
    showScheduled && (
      <Chip key="date" className={cn(overdue && "text-chart-2")}>
        <CalendarDays className="size-3" />
        {dayLabel(task.scheduledDate!)}
      </Chip>
    ),
    showDate && !task.scheduledDate && task.scheduledWeek && task.list === "active" && (
      <Chip key="week">
        <CalendarDays className="size-3" />
        {weekLabel(task.scheduledWeek)}
      </Chip>
    ),
    time && (
      <Chip key="time">
        <Clock className="size-3" />
        {time}
      </Chip>
    ),
    repeatLabel && (
      <Chip key="repeat" title={t("meta.repeats", { rule: repeatLabel })}>
        <Repeat className="size-3" aria-hidden />
        <span className="sr-only">{t("meta.repeats", { rule: repeatLabel })}</span>
      </Chip>
    ),
    task.dueDate && (
      <Chip key="due" className={cn(dueSoon && "text-destructive")}>
        <Flag className="size-3" />
        {t("meta.due", { day: inlineDay(task.dueDate) })}
      </Chip>
    ),
    task.estimateMin && (
      <Chip key="estimate">
        <Timer className="size-3" />
        {duration(task.estimateMin)}
      </Chip>
    ),
    waiting.length > 0 && (
      <Chip key="waiting" className="text-chart-2">
        <Hourglass className="size-3" />
        <span className="truncate">{t("meta.waitingOn", { names: waiting.map((p) => p.name).join(", ") })}</span>
      </Chip>
    ),
    related.length > 0 && (
      <Chip key="people">
        <User className="size-3" />
        <span className="truncate">{related.map((p) => p.name).join(", ")}</span>
      </Chip>
    ),
    task.subtaskCount > 0 && (
      <Chip key="subtasks">
        <ListChecks className="size-3" />
        {t("meta.subtasks", { done: task.subtaskDoneCount, total: task.subtaskCount })}
      </Chip>
    ),
    !hidePriority &&
      task.priority > 0 && (
      <Chip key="priority" className={PRIORITY_COLOR[task.priority as 1 | 2 | 3]}>
        <Flag className="size-3 fill-current" />
        <span className="sr-only">{t(`priority.${task.priority as 1 | 2 | 3}`)}</span>
      </Chip>
    ),
  ].filter(Boolean);

  if (chips.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground", className)}>
      {chips}
    </div>
  );
}
