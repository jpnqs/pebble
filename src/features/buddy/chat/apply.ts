"use client";

import {
  createTask,
  deleteTask,
  moveTask,
  setFocus,
  setTaskStatus,
  updateTask,
  type ActionResult,
} from "@/server/tasks/actions";
import type { ChatChange } from "./lib";

type Undo = () => Promise<unknown>;

/** Runs one confirmed change through the task actions; returns how to take it back. */
async function applyOne(change: ChatChange): Promise<Undo | null> {
  const ok = <T>(r: ActionResult<T>) => (r.ok ? r.data : null);
  switch (change.kind) {
    case "create": {
      const task = ok(await createTask(change.input));
      return task ? () => deleteTask(task.id) : null;
    }
    case "status": {
      const done = ok(await setTaskStatus(change.taskId, change.status));
      return done ? () => setTaskStatus(change.taskId, change.status === "done" ? "open" : "done") : null;
    }
    case "move":
      if (!ok(await moveTask(change.taskId, change.placement))) return null;
      return async () => {
        await moveTask(change.taskId, change.undo);
        // Moving clears the start time and today's focus; put them back too.
        if (change.undoTime) await updateTask(change.taskId, { scheduledTime: change.undoTime });
        if (change.undoFocus) await setFocus(change.taskId, true);
      };
    case "focus":
      return ok(await setFocus(change.taskId, change.on)) ? () => setFocus(change.taskId, !change.on) : null;
    case "edit":
      return ok(await updateTask(change.taskId, change.patch)) ? () => updateTask(change.taskId, change.undo) : null;
  }
}

/**
 * Applies the changes the user confirmed, one after another (so the order Claude chose holds).
 * `undo` reverts the ones that went through, newest first.
 */
export async function applyChanges(changes: ChatChange[]) {
  const undos: Undo[] = [];
  let failed = 0;
  for (const change of changes) {
    const undo = await applyOne(change).catch(() => null);
    if (undo) undos.push(undo);
    else failed++;
  }
  return {
    applied: undos.length,
    failed,
    undo: async () => {
      for (const undo of undos.reverse()) await undo().catch(() => null);
    },
  };
}
