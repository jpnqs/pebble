"use client";

import { Columns3, List } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import type { TaskListCtx, TaskView } from "@/features/tasks";
import { useHotkeys } from "@/lib/keyboard/use-hotkeys";
import { cn } from "@/lib/utils";
import type { BoardColumn } from "../lib/board";
import { useProjectView, useRegisterViewOffer, type ProjectView } from "../lib/board-view";
import { ProjectBoard } from "./board/project-board";
import { ProjectTasks } from "./project-tasks";

/** The project's tasks as a list or as a kanban board (remembered per project on this device; `L` toggles). */
export function ProjectTasksSwitch({
  projectId,
  projectName,
  list,
  all,
  done,
  columns,
  ctx,
  children,
}: {
  projectId: string;
  projectName: string;
  /** Open tasks for the list view (without the ones waiting on someone). */
  list: TaskView[];
  /** Every open task, for the board. */
  all: TaskView[];
  done: TaskView[];
  columns: BoardColumn[];
  ctx: TaskListCtx;
  /** Sections shown under both views (waiting on, meetings). */
  children?: React.ReactNode;
}) {
  const t = useTranslations("projects.board.view");
  const [view, setView] = useProjectView(projectId);
  useRegisterViewOffer(view, setView);
  const toggle = useCallback(() => setView(view === "board" ? "list" : "board"), [view, setView]);
  useHotkeys([{ keys: "l", handler: toggle }]);

  const options: { value: ProjectView; label: string; icon: typeof List }[] = [
    { value: "list", label: t("list"), icon: List },
    { value: "board", label: t("board"), icon: Columns3 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <div role="group" aria-label={t("label")} className="inline-flex rounded-lg bg-muted p-0.5">
          {options.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => setView(value)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/30",
                view === value && "bg-background text-foreground shadow-xs",
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>
      </div>
      {view === "board" ? (
        <ProjectBoard projectId={projectId} open={all} done={done} columns={columns} ctx={ctx} />
      ) : (
        <ProjectTasks projectId={projectId} projectName={projectName} open={list} done={done} ctx={ctx} />
      )}
      {children && <div className="space-y-10 pt-4">{children}</div>}
    </div>
  );
}
