"use client";

import type { TaskView } from "@/server/tasks/queries";

/**
 * Slim timeline of today's tasks that have a start time. Owned by the week feature;
 * rendered by the Today view (receives the same tasks the list shows).
 */
export function TodayTimeline(_props: { tasks: TaskView[] }) {
  return null;
}
