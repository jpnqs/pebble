"use client";

import { ChevronRight, Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { ListSection, TaskList, type TaskListCtx, type TaskView } from "@/features/tasks";
import { cn } from "@/lib/utils";

/** Tasks attached to this meeting from the task panel (not its action items). Hidden when there are none. */
export function AttachedTasks({ meetingId, tasks, ctx }: { meetingId: string; tasks: TaskView[]; ctx: TaskListCtx }) {
  const t = useTranslations("meetings.attachedTasks");
  const [showDone, setShowDone] = useState(false);
  const ids = useMemo(() => new Set(tasks.map((x) => x.id)), [tasks]);
  const openTasks = useMemo(() => tasks.filter((x) => x.status === "open"), [tasks]);
  const doneTasks = useMemo(() => tasks.filter((x) => x.status === "done"), [tasks]);
  const doneCount = doneTasks.length;
  if (openTasks.length === 0 && doneCount === 0) return null;

  return (
    <ListSection title={t("title")} icon={<Link2 className="size-4" />} count={openTasks.length} className="mt-10">
      {openTasks.length > 0 && (
        <TaskList
          id={`meeting:${meetingId}:attached`}
          tasks={openTasks}
          ctx={ctx}
          match={(x) => ids.has(x.id) && x.status === "open"}
          sortable={false}
          aria-label={t("title")}
        />
      )}
      {doneCount > 0 && (
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            className="flex items-center gap-1 rounded-lg px-1 py-1 text-xs text-muted-foreground hover:text-foreground"
            aria-expanded={showDone}
          >
            <ChevronRight className={cn("size-3.5 transition-transform", showDone && "rotate-90")} />
            {t("done")} <span className="tabular-nums">{doneCount}</span>
          </button>
          {showDone && (
            <TaskList
              id={`meeting:${meetingId}:attached-done`}
              tasks={doneTasks}
              ctx={ctx}
              match={(x) => ids.has(x.id) && x.status === "done"}
              sortable={false}
              focusToggle={false}
            />
          )}
        </div>
      )}
    </ListSection>
  );
}
