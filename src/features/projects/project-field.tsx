"use client";

import type { TaskView } from "@/server/tasks/queries";

/**
 * Project picker inside the task detail panel. Owned by the projects feature;
 * rendered by the tasks feature. Persists via `updateTask(taskId, { projectId })`.
 */
export function ProjectField(_props: { taskId: string; project: TaskView["project"] }) {
  return null;
}
