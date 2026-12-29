/**
 * Public building blocks of the tasks feature, for reuse by Week, Projects, People, Meetings, Routines.
 * Client-safe only (the route entry points live in `./views/pages`, server-only).
 *
 * Typical use from a server component:
 *
 * ```tsx
 * const ctx = await getUserContext();
 * const tasks = await listTasks(ctx, eq(tasks.projectId, id));
 * <TaskList
 *   id={`project:${id}`}
 *   tasks={tasks}
 *   ctx={{ today: ctx.today, weekStartsOn: ctx.weekStartsOn }}
 *   showProject={false}
 *   addPlacement={{ kind: "anytime" }}
 *   addDefaults={{ projectId: id }}
 * />
 * ```
 * (`match` / `renderActions` are functions, so pass them from a small client wrapper.)
 */

// Lists and rows
export { TaskList, useResolvedTasks, COMPLETE_DELAY_MS } from "./components/task-list";
export type { TaskListProps, UseResolvedTasksOptions } from "./components/task-list";
export { TaskRow } from "./components/task-row";
export { InboxTriage } from "./components/inbox-triage";
export type { TaskRowProps } from "./components/task-row";
export { TaskCheckbox } from "./components/task-checkbox";
export { PRIORITY_COLOR, TaskMeta, useDayLabel, useDuration, useRecurrenceLabel } from "./components/task-meta";
export { useTaskMenu } from "./components/use-task-menu";
export { AddTaskRow } from "./components/add-task-row";
export { PlacementPicker, QUICK_PLACEMENTS } from "./components/placement-picker";
export { ListSection } from "./components/list-section";
export { TaskListSkeleton, ViewSkeleton } from "./components/skeletons";

// Actions, detail panel, keyboard
export { useTaskActions, undoLast } from "./use-task-actions";
export type { TaskActions } from "./use-task-actions";
export { useTaskDetail, taskDetail } from "./use-task-detail";
export type { DetailFocus } from "./use-task-detail";
export { useOptimisticTask } from "./lib/optimistic-store";
export { TASK_LIST_SHORTCUTS } from "./shortcuts";

// Types and helpers
export type { TaskListCtx, TaskView } from "./lib/model";
export { sumEstimates, splitFocus, placementOf, TITLE_MAX } from "./lib/model";
export { projectColor } from "./lib/project-color";
