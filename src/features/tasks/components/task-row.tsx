"use client";

import { CalendarDays, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import type { Placement } from "@/lib/tasks/placement";
import { cn } from "@/lib/utils";
import type { TaskListCtx, TaskView } from "../lib/model";
import { PlacementPicker } from "./placement-picker";
import { TaskCheckbox } from "./task-checkbox";
import { TaskMeta } from "./task-meta";

export type TaskRowProps = {
  task: TaskView;
  ctx: TaskListCtx;
  /** Keyboard selection highlight. */
  selected?: boolean;
  /** Checked and fading out (the list removes it after the animation). */
  completing?: boolean;
  showDate?: boolean;
  showProject?: boolean;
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
};

/** One task: round checkbox, title, quiet meta line, hover actions. */
export function TaskRow({
  task,
  ctx,
  selected,
  completing,
  showDate,
  showProject,
  onToggle,
  onOpen,
  onSelect,
  onToggleFocus,
  datePickerOpen = false,
  onDatePickerOpenChange,
  onPlace,
  actions,
}: TaskRowProps) {
  const t = useTranslations("tasks");
  const done = task.status === "done" || completing;
  const focused = task.focusDate === ctx.today && task.status === "open";

  return (
    <Popover open={datePickerOpen} onOpenChange={onDatePickerOpenChange}>
      <PopoverAnchor asChild>
        <div
          data-task-row={task.id}
          aria-selected={selected}
          role="option"
          onClick={() => {
            onSelect?.();
            onOpen();
          }}
          className={cn(
            "group/row relative flex min-h-11 cursor-pointer items-center gap-1 rounded-xl pr-2 transition-colors md:min-h-10",
            selected ? "bg-accent/70" : "hover:bg-muted/60",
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
                "truncate text-[15px] leading-snug transition-colors duration-300 md:text-sm",
                done && "text-muted-foreground line-through decoration-muted-foreground/50",
              )}
            >
              {task.title}
            </div>
            <TaskMeta task={task} ctx={ctx} showDate={showDate} showProject={showProject} className="mt-0.5" />
          </div>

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
            onPick={(p) => {
              onDatePickerOpenChange?.(false);
              onPlace(p);
            }}
          />
        </PopoverContent>
      )}
    </Popover>
  );
}
