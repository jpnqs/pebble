"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { toast } from "sonner";
import { formatDay } from "@/lib/dates";
import { carryAfterMove, carryAfterStatus } from "@/lib/tasks/carry";
import { MAX_FOCUS, placementPatch, type Placement } from "@/lib/tasks/placement";
import {
  createTask,
  deleteTask,
  moveTask,
  moveTasks,
  reorderTask,
  restoreTask,
  setFocus,
  setTaskPhase,
  setTaskStatus,
  touchTask,
  updateTask,
  type ActionResult,
  type CreateTaskInput,
  type UpdateTaskInput,
} from "@/server/tasks/actions";
import { draftTask, placementOf, TEMP_PREFIX, type TaskListCtx, type TaskView } from "./lib/model";
import { optimistic } from "./lib/optimistic-store";
import { UndoStack } from "./lib/undo-stack";
import { useTaskErrorMessage } from "./use-task-error";
import { buddy } from "@/features/buddy/store";

/** Session-wide undo stack (Ctrl/⌘ Z pops it, toasts take their own entry). */
const undoStack = new UndoStack();
let tempCounter = 0;
let undoCounter = 0;

/** A draft whose create failed has no server id: report it like a vanished task. */
const MISSING = { ok: false, error: "not_found", code: "not_found" } as const;

/** Undo the most recent task action. Returns false when there is nothing to undo. */
export function undoLast() {
  const entry = undoStack.pop();
  if (!entry) return false;
  toast.dismiss(entry.id);
  void entry.undo();
  return true;
}

type PlaceKey = Placement["kind"];

/**
 * Optimistic task actions with undo toasts. Every action updates all lists on the page immediately,
 * calls the server action, and rolls back with an error toast if it fails.
 *
 * ```tsx
 * const actions = useTaskActions(ctx);
 * actions.complete(task);
 * actions.move(task, { kind: "tomorrow" });
 * ```
 */
export function useTaskActions(ctx: TaskListCtx) {
  const t = useTranslations("tasks");
  const errorMessage = useTaskErrorMessage();
  const { today, weekStartsOn } = ctx;

  return useMemo(() => {
    const placeCtx = { today, weekStartsOn };
    const dayLabel = (day: string) =>
      formatDay(day, today, {
        today: t("dayInline.today"),
        tomorrow: t("dayInline.tomorrow"),
        yesterday: t("dayInline.yesterday"),
      });

    const failed = (res: ActionResult<unknown>) => {
      if (res.ok) return false;
      toast.error(errorMessage(res));
      return true;
    };

    /** Shows an undo toast and records the undo on the session stack. */
    const offerUndo = (message: string, undo: () => unknown, opts: { toast?: boolean } = {}) => {
      const id = `task-undo-${++undoCounter}`;
      const run = () => {
        if (!undoStack.take(id)) return;
        toast.dismiss(id);
        void undo();
      };
      undoStack.push({ id, label: message, undo });
      if (opts.toast !== false) toast(message, { id, action: { label: t("toast.undo"), onClick: run } });
    };

    const placeLabel = (placement: Placement) => {
      if (placement.kind === "date") {
        // A picked day reads as one too: "Moved to Friday", "Moved to tomorrow".
        if (placement.date === today) return t("toast.movedToday");
        return t("toast.movedDay", { day: dayLabel(placement.date) });
      }
      const kind: PlaceKey = placement.kind;
      const keys: Partial<Record<PlaceKey, Parameters<typeof t>[0]>> = {
        inbox: "toast.movedInbox",
        today: "toast.movedToday",
        tomorrow: "toast.movedTomorrow",
        thisWeek: "toast.movedThisWeek",
        nextWeek: "toast.movedNextWeek",
        someday: "toast.movedSomeday",
      };
      return t(keys[kind] ?? "toast.moved");
    };

    const placeFields = (task: TaskView) => ({
      list: task.list,
      scheduledDate: task.scheduledDate,
      scheduledWeek: task.scheduledWeek,
      scheduledTime: task.scheduledTime,
      focusDate: task.focusDate,
      carryCount: task.carryCount,
    });

    /** The optimistic patch for moving `task` (placement plus the carry-over count). */
    const movePatch = (task: TaskView, placement: Placement) => {
      const place = placementPatch(placement, placeCtx, task);
      return { ...place, carryCount: carryAfterMove(task, place, today) };
    };

    /** Put a task back exactly where it was (placement, start time, focus). */
    async function restorePlace(task: TaskView) {
      const settle = optimistic.patch(task.id, placeFields(task));
      const id = await optimistic.resolveId(task.id);
      if (!id) return settle();
      const res = await moveTask(id, placementOf(task), { carryCount: task.carryCount });
      if (res.ok && task.scheduledTime) await updateTask(id, { scheduledTime: task.scheduledTime });
      if (res.ok && task.focusDate === today) await setFocus(id, true);
      failed(res);
      settle();
    }

    async function setStatus(task: TaskView, status: "open" | "done", withUndo: boolean) {
      const prev = { status: task.status, completedAt: task.completedAt, carryCount: task.carryCount };
      const settle = optimistic.patch(task.id, {
        status,
        completedAt: status === "done" ? new Date() : null,
        carryCount: carryAfterStatus(task, status),
      });
      if (status === "done" && withUndo) buddy.celebrate();
      const id = await optimistic.resolveId(task.id);
      const res = id ? await setTaskStatus(id, status) : MISSING;
      if (failed(res) || !res.ok) return settle(prev);
      settle();
      // Reopening a recurring task removed its untouched next occurrence: hide it everywhere now.
      const occurrence = res.data.occurrence;
      if (occurrence?.removedId) optimistic.remove(occurrence.removedId)();
      if (withUndo) {
        const next = occurrence?.created?.scheduledDate ?? occurrence?.existing?.scheduledDate;
        const message =
          status === "done"
            ? next
              ? t("toast.completedNext", { day: dayLabel(next) })
              : t("toast.completed")
            : t("toast.reopened");
        offerUndo(message, () =>
          setStatus(task, prev.status === "done" ? "done" : "open", false),
        );
      }
    }

    async function focus(task: TaskView, on: boolean, withUndo: boolean) {
      if (on && task.focusDate !== today) {
        const count = optimistic.all().filter((x) => x.focusDate === today && x.status === "open").length;
        if (count >= MAX_FOCUS) {
          toast(t("toast.focusLimit"));
          return;
        }
      }
      const prev = placeFields(task);
      const settle = optimistic.patch(
        task.id,
        on ? { ...movePatch(task, { kind: "today" }), focusDate: today } : { focusDate: null },
      );
      const id = await optimistic.resolveId(task.id);
      const res = id ? await setFocus(id, on) : MISSING;
      if (failed(res)) return settle(prev);
      settle();
      if (withUndo) {
        offerUndo(on ? t("toast.focused") : t("toast.unfocused"), () =>
          on ? restorePlace(task) : focus({ ...task, focusDate: null }, true, false),
        );
      }
    }

    return {
      /** Mark done (with undo toast). */
      complete: (task: TaskView) => setStatus(task, "done", true),
      /** Mark open again (with undo toast). */
      reopen: (task: TaskView) => setStatus(task, "open", true),

      /** Move to a planning place (with undo toast). */
      async move(task: TaskView, placement: Placement) {
        const settle = optimistic.patch(task.id, movePatch(task, placement));
        const id = await optimistic.resolveId(task.id);
        const res = id ? await moveTask(id, placement) : MISSING;
        if (failed(res)) return settle(placeFields(task));
        settle();
        offerUndo(placeLabel(placement), () => restorePlace(task));
      },

      /** Move several tasks at once (one undo for all). */
      async moveMany(list: TaskView[], placement: Placement) {
        if (list.length === 0) return;
        const settles = list.map((task) => optimistic.patch(task.id, movePatch(task, placement)));
        const ids = (await Promise.all(list.map((task) => optimistic.resolveId(task.id)))).filter(
          (x): x is string => Boolean(x),
        );
        const res = await moveTasks(ids, placement);
        if (failed(res)) return settles.forEach((settle, i) => settle(placeFields(list[i]!)));
        settles.forEach((settle) => settle());
        offerUndo(t("toast.movedMany", { count: list.length }), () => Promise.all(list.map(restorePlace)));
      },

      /** Delete (with undo toast that restores it). */
      async remove(task: TaskView) {
        const settle = optimistic.remove(task.id);
        const id = await optimistic.resolveId(task.id);
        const res = id ? await deleteTask(id) : MISSING;
        if (failed(res) || !res.ok) return settle(true);
        settle();
        const deleted = res.data;
        offerUndo(t("toast.deleted"), async () => {
          optimistic.unremove(task.id);
          failed(await restoreTask(deleted));
        });
      },

      /** Someday check-in "Keep": counts as touched now (with undo). */
      async keep(task: TaskView) {
        const before = new Date(task.updatedAt);
        const settle = optimistic.patch(task.id, { updatedAt: new Date() });
        const id = await optimistic.resolveId(task.id);
        const res = id ? await touchTask(id) : MISSING;
        if (failed(res)) return settle({ updatedAt: before });
        settle();
        offerUndo(t("toast.kept"), async () => {
          const back = optimistic.patch(task.id, { updatedAt: before });
          failed(await touchTask(id!, before.toISOString()));
          back();
        });
      },

      /** Someday check-in "Let go": cancels the task (it stays findable in All tasks), with undo. */
      async letGo(task: TaskView) {
        const settle = optimistic.patch(task.id, { status: "cancelled" });
        const id = await optimistic.resolveId(task.id);
        const res = id ? await setTaskStatus(id, "cancelled") : MISSING;
        if (failed(res)) return settle({ status: task.status });
        settle();
        offerUndo(t("toast.letGo"), async () => {
          const back = optimistic.patch(task.id, { status: task.status });
          failed(await setTaskStatus(id!, "open"));
          back();
        });
      },

      /** Toggle "focus today" (max 3; moves the task to today). */
      toggleFocus: (task: TaskView) => focus(task, task.focusDate !== today, true),
      setFocus: (task: TaskView, on: boolean) => focus(task, on, true),

      /** Edit fields (detail panel). No toast; returns whether it saved. */
      async update(task: TaskView, patch: UpdateTaskInput) {
        const prev = Object.fromEntries(Object.keys(patch).map((k) => [k, task[k as keyof TaskView]])) as Partial<TaskView>;
        const settle = optimistic.patch(task.id, patch as Partial<TaskView>);
        const id = await optimistic.resolveId(task.id);
        const res = id ? await updateTask(id, patch) : MISSING;
        if (failed(res)) {
          settle(prev);
          return false;
        }
        settle();
        return true;
      },

      /** Put the task in another project, or in none (with undo toast, which also restores its phase). */
      async setProject(task: TaskView, project: TaskView["project"]) {
        const prev = { projectId: task.projectId, project: task.project, phaseId: task.phaseId };
        const settle = optimistic.patch(task.id, { projectId: project?.id ?? null, project, phaseId: null });
        const id = await optimistic.resolveId(task.id);
        const res = id ? await updateTask(id, { projectId: project?.id ?? null }) : MISSING;
        if (failed(res)) return settle(prev);
        settle();
        offerUndo(project ? t("toast.movedProject", { name: project.name }) : t("toast.removedProject"), async () => {
          const back = optimistic.patch(task.id, prev);
          const undone = await updateTask(id!, { projectId: prev.projectId });
          if (!failed(undone) && prev.phaseId) failed(await setTaskPhase(id!, prev.phaseId));
          back();
        });
      },

      /** Reorder between neighbours; undo goes on the Ctrl/⌘ Z stack only (no toast). */
      async reorder(
        task: TaskView,
        to: { beforeId: string | null; afterId: string | null; rank: string },
        from: { beforeId: string | null; afterId: string | null },
      ) {
        // Rows added a moment ago still carry a temporary id: send the server ids.
        const serverIds = (ids: (string | null)[]) =>
          Promise.all(ids.map((x) => (x ? optimistic.resolveId(x) : Promise.resolve(null))));
        const settle = optimistic.patch(task.id, { rank: to.rank });
        const [id, beforeId, afterId] = await serverIds([task.id, to.beforeId, to.afterId]);
        const res = id ? await reorderTask(id, beforeId ?? null, afterId ?? null) : MISSING;
        if (failed(res)) return settle({ rank: task.rank });
        settle();
        offerUndo(
          t("toast.reordered"),
          async () => {
            const back = optimistic.patch(task.id, { rank: task.rank });
            const [prevBefore, prevAfter] = await serverIds([from.beforeId, from.afterId]);
            failed(await reorderTask(id!, prevBefore ?? null, prevAfter ?? null));
            back();
          },
          { toast: false },
        );
      },

      /** Create a task; it shows up in list `listId` (or any list whose `match` accepts it) right away. */
      async create(input: CreateTaskInput, listId: string) {
        const placement: Placement = (input.placement as Placement | undefined) ?? { kind: "inbox" };
        const tempId = `${TEMP_PREFIX}${++tempCounter}`;
        const draft = draftTask(
          {
            ...placementPatch(placement, placeCtx),
            title: input.title.trim(),
            projectId: input.projectId ?? null,
            boardColumnId: input.boardColumnId ?? null,
            priority: input.priority ?? 0,
            estimateMin: input.estimateMin ?? null,
            dueDate: input.dueDate ?? null,
            recurrence: input.recurrence ?? null,
          },
          tempId,
          input.prepend ? "" : `~${String(tempCounter).padStart(6, "0")}`,
        );
        const request = createTask(input).then((res) => {
          if (failed(res) || !res.ok) return null;
          return res.data.id;
        });
        optimistic.create({ task: draft, listId }, request);
        return request;
      },
    };
  }, [t, errorMessage, today, weekStartsOn]);
}

export type TaskActions = ReturnType<typeof useTaskActions>;
