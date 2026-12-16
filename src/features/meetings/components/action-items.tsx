"use client";

import { ChevronRight, ListChecks } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { ListSection, TaskList, useResolvedTasks, type TaskListCtx, type TaskView } from "@/features/tasks";
import { TurnIntoRoutine } from "@/features/projects/components/turn-into-routine";
import { cn } from "@/lib/utils";

/** Tasks created from this meeting: open ones (with an add row), done ones folded away. */
export function ActionItems({
  meetingId,
  meetingTitle,
  projectId,
  tasks,
  ctx,
}: {
  meetingId: string;
  /** For "Turn into a routine" (the routine's suggested name). */
  meetingTitle: string;
  projectId: string | null;
  tasks: TaskView[];
  ctx: TaskListCtx;
}) {
  const t = useTranslations("meetings.actionItems");
  const [showDone, setShowDone] = useState(false);

  const isOpen = useCallback((x: TaskView) => x.meetingId === meetingId && x.status === "open", [meetingId]);
  const isDone = useCallback((x: TaskView) => x.meetingId === meetingId && x.status === "done", [meetingId]);
  // Stable arrays: TaskList re-registers its pool whenever `tasks` changes identity.
  const openTasks = useMemo(() => tasks.filter((x) => x.status === "open"), [tasks]);
  const doneTasks = useMemo(() => tasks.filter((x) => x.status === "done"), [tasks]);
  // All of this meeting's tasks with optimistic changes applied, for the counts.
  const isMine = useCallback((x: TaskView) => x.meetingId === meetingId, [meetingId]);
  const all = useResolvedTasks(tasks, { listId: `meeting:${meetingId}:all`, match: isMine, sort: "none" });
  const openCount = all.filter((x) => x.status === "open").length;
  const doneCount = all.filter((x) => x.status === "done").length;

  return (
    <ListSection
      title={t("title")}
      icon={<ListChecks className="size-4" />}
      count={openCount}
      action={<TurnIntoRoutine name={meetingTitle} titles={all.map((x) => x.title)} />}
      className="mt-10"
    >
      <TaskList
        id={`meeting:${meetingId}:open`}
        tasks={openTasks}
        ctx={ctx}
        match={isOpen}
        showProject={false}
        addPlacement={{ kind: "inbox" }}
        addDefaults={{ meetingId, projectId }}
        addLabel={t("add")}
        aria-label={t("title")}
        emptyState={<p className="px-2 py-2 text-sm text-muted-foreground">{t("empty")}</p>}
      />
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
              id={`meeting:${meetingId}:done`}
              tasks={doneTasks}
              ctx={ctx}
              match={isDone}
              showProject={false}
              sortable={false}
              focusToggle={false}
            />
          )}
        </div>
      )}
    </ListSection>
  );
}
