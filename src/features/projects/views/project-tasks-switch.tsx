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
  doneTotal,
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
  /** How many finished tasks the project has (`done` may hold only the latest ones). */
  doneTotal: number;
  columns: BoardColumn[];
  ctx: TaskListCtx;
  /** Sections shown under both views (waiting on, meetings). */
  children?: React.ReactNode;
}) {
  const [view, setView] = useProjectView(projectId);
  useRegisterViewOffer(view, setView);
  const toggle = useCallback(() => setView(view === "board" ? "list" : "board"), [view, setView]);
  useHotkeys([{ keys: "l", handler: toggle }]);

  return (
    <>
      {view === "board" ? (
        <ProjectBoard projectId={projectId} open={all} done={done} doneTotal={doneTotal} columns={columns} ctx={ctx} />
      ) : (
        <ProjectTasks projectId={projectId} projectName={projectName} open={list} done={done} ctx={ctx} />
      )}
      {children && <div className="space-y-10 pt-10">{children}</div>}
    </>
  );
}

/** List / Board switch for a project's tasks; sits in the tab row and shares its state with `ProjectTasksSwitch`. */
export function ProjectViewToggle({ projectId }: { projectId: string }) {
  const t = useTranslations("projects.board.view");
  const [view, setView] = useProjectView(projectId);
  const options: { value: ProjectView; label: string; icon: typeof List }[] = [
    { value: "list", label: t("list"), icon: List },
    { value: "board", label: t("board"), icon: Columns3 },
  ];

  return (
    <div role="group" aria-label={t("label")} className="inline-flex shrink-0 rounded-lg bg-muted p-0.5">
      {options.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => setView(value)}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30",
            view === value && "bg-background text-foreground shadow-xs",
          )}
        >
          <Icon className="size-4" />
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * Widens the page (`has-[[data-wide-page]]` on the shell's main) while this project is shown as a board
 * or has a timeline,
 * on every tab, so switching to Notes or Decisions doesn't make the header jump.
 */
export function ProjectPageWidth({ projectId, timeline = false }: { projectId: string; timeline?: boolean }) {
  const [view] = useProjectView(projectId);
  // A project with a timeline is wide on every tab too, for the same reason.
  return view === "board" || timeline ? <span hidden data-wide-page /> : null;
}
