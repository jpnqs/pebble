"use client";

import { createDecision, deleteDecision } from "@/features/projects/actions";
import { lineToDecision } from "@/features/meetings/actions";
import { addPhase, addMilestone, deleteMilestone, deletePhase, restoreTimeline, setPhaseDates } from "@/features/projects/timeline-actions";
import {
  createTask,
  deleteTask,
  moveTask,
  setFocus,
  setTaskPhase,
  setTaskStatus,
  updateTask,
} from "@/server/tasks/actions";
import type { ChatChange } from "./lib";

type Undo = () => Promise<unknown>;

/** Runs one confirmed change through the task actions; returns how to take it back. */
async function applyOne(change: ChatChange, today: string | null): Promise<Undo | null> {
  const ok = <T>(r: { ok: true; data: T } | { ok: false }) => (r.ok ? r.data : null);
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
    case "phase_add": {
      const phase = ok(await addPhase(change.projectId, { name: change.name, startDate: change.startDate, endDate: change.endDate, color: change.color }));
      return phase ? () => deletePhase(phase.id) : null;
    }
    case "phase_move": {
      // The real action pushes the phases that depend on this one; its undo puts them all back.
      const moved = ok(await setPhaseDates(change.phaseId, { startDate: change.startDate, endDate: change.endDate }));
      return moved ? () => restoreTimeline(change.projectId, moved.undo) : null;
    }
    case "milestone_add": {
      const milestone = ok(await addMilestone(change.projectId, { name: change.name, date: change.date, phaseId: change.phaseId }));
      return milestone ? () => deleteMilestone(milestone.id) : null;
    }
    case "task_phase":
      return (await setTaskPhase(change.taskId, change.phaseId)).ok ? () => setTaskPhase(change.taskId, change.was) : null;
    case "decision_add": {
      const made = change.meetingId
        ? ok(await lineToDecision(change.meetingId, change.text))
        : ok(await createDecision(change.projectId, { title: change.text, context: "", decision: "", status: "accepted", decidedAt: today }));
      return made ? () => deleteDecision(made.id) : null;
    }
  }
}

/**
 * Applies the changes the user confirmed, one after another (so the order Claude chose holds).
 * `undo` reverts the ones that went through, newest first.
 */
export async function applyChanges(changes: ChatChange[], today: string | null) {
  const undos: Undo[] = [];
  let failed = 0;
  for (const change of changes) {
    const undo = await applyOne(change, today).catch(() => null);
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
