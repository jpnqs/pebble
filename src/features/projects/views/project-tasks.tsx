"use client";

import { ChevronRight, Footprints } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { ListSection, TaskList, useResolvedTasks, type TaskListCtx, type TaskView } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { TurnIntoRoutine } from "../components/turn-into-routine";

const EMPTY: TaskView[] = [];

/** Open project tasks (any placement) with an add row, the next-step hint and a collapsed Done list. */
export function ProjectTasks({
  projectId,
  projectName,
  open,
  done,
  ctx,
}: {
  projectId: string;
  /** For "Turn into a routine" (the routine's suggested name). */
  projectName: string;
  open: TaskView[];
  done: TaskView[];
  ctx: TaskListCtx;
}) {
  const t = useTranslations("projects.page");
  const [showDone, setShowDone] = useState(false);

  // With `match`, tasks moved to another day stay here, completed ones move to Done instantly.
  // Tasks waiting on someone live in the "Waiting on" section below, not twice.
  const matchOpen = useCallback(
    (task: TaskView) => task.projectId === projectId && task.status === "open" && !isWaiting(task),
    [projectId],
  );
  const matchDone = useCallback((task: TaskView) => task.projectId === projectId && task.status === "done", [projectId]);

  // Live view of everything open in this project (incl. drafts), for the next-step hint and counts.
  const liveOpen = useResolvedTasks(EMPTY, { listId: `project-hint:${projectId}`, match: matchOpen });
  const liveDone = useResolvedTasks(done, { listId: `project-done-count:${projectId}`, match: matchDone });

  return (
    <div className="space-y-6">
      {liveOpen.length === 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-dashed border-primary/30 bg-accent/40 px-4 py-3">
          <Footprints className="mt-0.5 size-4 shrink-0 text-primary" />
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{t("nextStepHint")}</p>
            <p className="text-sm text-muted-foreground">{t("nextStepBody")}</p>
          </div>
        </div>
      )}

      <ListSection
        title={t("openTasks")}
        count={liveOpen.length}
        action={<TurnIntoRoutine name={projectName} titles={liveOpen.map((task) => task.title)} />}
      >
        <TaskList
          id={`project:${projectId}`}
          tasks={open}
          ctx={ctx}
          match={matchOpen}
          showProject={false}
          addPlacement={{ kind: "anytime" }}
          addDefaults={{ projectId }}
          addLabel={t("addTask")}
          aria-label={t("openTasks")}
        />
      </ListSection>

      {liveDone.length > 0 && (
        <section className="space-y-1">
          <button
            type="button"
            aria-expanded={showDone}
            onClick={() => setShowDone((v) => !v)}
            className="flex min-h-8 items-center gap-1.5 rounded-lg px-1 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
          >
            <ChevronRight className={cn("size-4 transition-transform", showDone && "rotate-90")} />
            {t("done")}
            <span className="text-xs font-normal tabular-nums">{liveDone.length}</span>
          </button>
          {showDone && (
            <TaskList
              id={`project-done:${projectId}`}
              tasks={done}
              ctx={ctx}
              match={matchDone}
              sort="none"
              showProject={false}
              sortable={false}
              focusToggle={false}
              aria-label={t("done")}
            />
          )}
        </section>
      )}
    </div>
  );
}

const isWaiting = (task: TaskView) => task.people.some((p) => p.role === "waiting_on");
