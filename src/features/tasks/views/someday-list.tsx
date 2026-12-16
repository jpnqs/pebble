"use client";

import { CalendarRange, Check, Leaf } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { TaskList } from "../components/task-list";
import type { TaskListCtx, TaskView } from "../lib/model";
import { asksStillWanted } from "../lib/stale";
import { useTaskActions } from "../use-task-actions";

/**
 * Someday list with a quick "promote to this week" on each row. Tasks untouched for a long time
 * quietly ask "Still want this?" (Keep / Let go, both with undo).
 */
export function SomedayList({
  tasks,
  ctx,
  emptyState,
}: {
  tasks: TaskView[];
  ctx: TaskListCtx;
  emptyState?: React.ReactNode;
}) {
  const t = useTranslations("tasks.someday");
  const actions = useTaskActions(ctx);
  return (
    <TaskList
      id="someday"
      tasks={tasks}
      ctx={ctx}
      showDate={false}
      addPlacement={{ kind: "someday" }}
      aria-label={t("title")}
      emptyState={emptyState}
      renderDetail={(task) =>
        asksStillWanted(task, ctx.today) ? (
          <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground" onClick={(e) => e.stopPropagation()}>
            <span className="mr-0.5">{t("stillWanted")}</span>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs font-normal max-md:h-9" onClick={() => void actions.keep(task)}>
              <Check />
              {t("keep")}
            </Button>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs font-normal max-md:h-9" onClick={() => void actions.letGo(task)}>
              <Leaf />
              {t("letGo")}
            </Button>
          </div>
        ) : null
      }
      renderActions={(task) => (
        <Button
          variant="ghost"
          size="sm"
          title={t("promote")}
          aria-label={t("promote")}
          onClick={() => void actions.move(task, { kind: "thisWeek" })}
          className="h-9 px-2 text-muted-foreground md:h-7"
        >
          <CalendarRange />
          <span className="hidden sm:inline">{t("promoteShort")}</span>
        </Button>
      )}
    />
  );
}
