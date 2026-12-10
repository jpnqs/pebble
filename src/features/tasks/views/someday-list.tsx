"use client";

import { CalendarRange } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { TaskList } from "../components/task-list";
import type { TaskListCtx, TaskView } from "../lib/model";
import { useTaskActions } from "../use-task-actions";

/** Someday list with a quick "promote to this week" on each row. */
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
