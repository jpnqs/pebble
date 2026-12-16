"use client";

import { format, parseISO } from "date-fns";
import { Calendar as CalendarIcon, CalendarArrowRight, CalendarRange, Cloud, Inbox, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { Calendar } from "@/components/ui/calendar";
import type { Placement } from "@/lib/tasks/placement";
import { cn } from "@/lib/utils";
import { whereIs } from "@/lib/tasks/placement";
import { addDaysISO } from "@/lib/dates";
import type { TaskListCtx, TaskView } from "../lib/model";

export const QUICK_PLACEMENTS = [
  { kind: "inbox", icon: Inbox },
  { kind: "today", icon: Sun },
  { kind: "tomorrow", icon: CalendarArrowRight },
  { kind: "thisWeek", icon: CalendarRange },
  { kind: "someday", icon: Cloud },
] as const satisfies { kind: Placement["kind"]; icon: typeof Inbox }[];

export type QuickPlacementKind = (typeof QUICK_PLACEMENTS)[number]["kind"];

/** Which quick placement (if any) describes where the task is now. */
export function currentQuickPlacement(
  task: Pick<TaskView, "list" | "scheduledDate" | "scheduledWeek">,
  ctx: TaskListCtx & { weekStart?: string },
): QuickPlacementKind | null {
  const where = whereIs(task, ctx);
  if (where === "inbox" || where === "today" || where === "someday") return where;
  if (task.scheduledDate === addDaysISO(ctx.today, 1)) return "tomorrow";
  if (where === "week") return "thisWeek";
  return null;
}

/** Quick placement buttons plus a calendar; used in the row date popover and the detail panel. */
export function PlacementPicker({
  task,
  ctx,
  onPick,
  showInbox = true,
  keyHint = false,
  className,
}: {
  task?: Pick<TaskView, "list" | "scheduledDate" | "scheduledWeek">;
  ctx: TaskListCtx;
  onPick: (placement: Placement) => void;
  showInbox?: boolean;
  /** Mention the 1–7 weekday keys (the task list's date popover, keyboards only). */
  keyHint?: boolean;
  className?: string;
}) {
  const t = useTranslations("tasks.place");
  const current = task ? currentQuickPlacement(task, ctx) : null;
  const selected = task?.scheduledDate ? parseISO(task.scheduledDate) : undefined;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="grid grid-cols-2 gap-1">
        {QUICK_PLACEMENTS.filter((p) => showInbox || p.kind !== "inbox").map(({ kind, icon: Icon }) => (
          <button
            key={kind}
            type="button"
            onClick={() => onPick({ kind })}
            className={cn(
              "flex h-9 items-center gap-2 rounded-lg px-2.5 text-left text-sm transition-colors hover:bg-muted",
              current === kind && "bg-accent text-accent-foreground",
            )}
          >
            <Icon className="size-4 text-muted-foreground" />
            {t(kind)}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <CalendarIcon className="size-3" /> {t("pickDate")}
      </div>
      <Calendar
        mode="single"
        selected={selected}
        defaultMonth={selected ?? parseISO(ctx.today)}
        weekStartsOn={ctx.weekStartsOn as 0 | 1 | 2 | 3 | 4 | 5 | 6}
        onSelect={(d) => d && onPick({ kind: "date", date: format(d, "yyyy-MM-dd") })}
        className="self-center"
      />
      {keyHint && (
        <p className="px-1 text-xs text-muted-foreground pointer-coarse:hidden">{t("weekdayKeys")}</p>
      )}
    </div>
  );
}
