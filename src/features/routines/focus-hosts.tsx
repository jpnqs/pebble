"use client";

import { Buddy } from "@/features/buddy/buddy";
import { TaskDetailHost } from "@/features/tasks/detail-host";

/** Shell-level pieces a focus screen still needs: the task detail panel (and its Ctrl/⌘ Z undo) and the buddy. */
export function FocusHosts() {
  return (
    <>
      <TaskDetailHost />
      <Buddy placement="corner" />
    </>
  );
}
