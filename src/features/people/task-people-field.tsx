"use client";

import type { TaskView } from "@/server/tasks/queries";

/**
 * People / "waiting on" picker inside the task detail panel. Owned by the people feature;
 * rendered by the tasks feature. Persists via `setTaskPeople(taskId, links)`.
 */
export function TaskPeopleField(_props: { taskId: string; people: TaskView["people"] }) {
  return null;
}
