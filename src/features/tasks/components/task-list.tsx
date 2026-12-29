"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { MenuEntry } from "@/components/item-menu/menu";
import { useHotkeys, type Hotkey } from "@/lib/keyboard/use-hotkeys";
import { weekdayDate, type Placement } from "@/lib/tasks/placement";
import { cn } from "@/lib/utils";
import type { CreateTaskInput } from "@/server/tasks/actions";
import { followsGoKey, followsKey, trackKeys } from "../lib/go-keys";
import { rankForIndex, resolveTasks, selectionAfterChange, type TaskListCtx, type TaskView } from "../lib/model";
import { optimistic, pruneSettled, useOptimisticState } from "../lib/optimistic-store";
import { useRememberCtx } from "../lib/page-ctx";
import {
  clearSelection,
  enterOpensDetails,
  listIdsInDom,
  listKeysBlocked,
  select,
  selectionStore,
  useSelection,
} from "../lib/selection";
import { useTaskActions } from "../use-task-actions";
import { taskDetail } from "../use-task-detail";
import { AddTaskRow } from "./add-task-row";
import { TaskRow } from "./task-row";
import { useTaskMenu } from "./use-task-menu";

/** How long a checked row stays visible (check animation) before it leaves the list. */
export const COMPLETE_DELAY_MS = 600;

export type UseResolvedTasksOptions = {
  /** Stable list id; also used to attribute tasks created from this list. */
  listId?: string;
  /** Membership rule; see `TaskListProps.match`. */
  match?: (task: TaskView) => boolean;
  sort?: "rank" | "none";
};

/**
 * Server tasks merged with the page's optimistic state (completions, moves, drafts, …).
 * Also registers `tasks` in the page pool so lists with a `match` rule can pick them up.
 */
export function useResolvedTasks(tasks: TaskView[], { listId, match, sort }: UseResolvedTasksOptions = {}) {
  const autoId = useId();
  const id = listId ?? autoId;
  const state = useOptimisticState();

  useEffect(() => {
    optimistic.register(id, tasks);
    return () => optimistic.unregister(id);
  }, [id, tasks]);

  // Fresh server props: optimistic changes that already settled are now part of the data.
  useEffect(() => {
    pruneSettled();
  }, [tasks]);

  return useMemo(
    () =>
      resolveTasks({
        base: tasks,
        pool: state.pool,
        created: state.created,
        overrides: state.overrides,
        match,
        listId: id,
        sort,
      }),
    [tasks, state, match, id, sort],
  );
}

export type TaskListProps = {
  /** Tasks from the server for this list, in display order. */
  tasks: TaskView[];
  /** Today's ISO date and week start (from `getUserContext()`). */
  ctx: TaskListCtx;
  /** Stable id (needed when the same list must keep its drafts across renders, e.g. "inbox"). */
  id?: string;
  /**
   * Membership rule. Without it a task leaves the list when it is completed, deleted or moved
   * to another place. With it, every task known on the page that matches is shown, so tasks
   * moved here from another list appear instantly (e.g. Today picks up a moved leftover).
   */
  match?: (task: TaskView) => boolean;
  /** "rank" (default) re-sorts by manual order; "none" keeps the server order. */
  sort?: "rank" | "none";
  /** Shown when the list is empty (the add row still renders below it). */
  emptyState?: React.ReactNode;
  /** Show scheduled date chips (never shown for today). Default true. */
  showDate?: boolean;
  /** Show the project chip. Default true (turn off inside a project). */
  showProject?: boolean;
  /** People left out of each row's meta line (e.g. the person whose page this is). */
  hidePeople?: readonly string[];
  /** Renders an inline "Add task" row that creates tasks in this placement. */
  addPlacement?: Placement;
  /** Extra fields for tasks created from the add row (e.g. `{ projectId }`). */
  addDefaults?: Omit<Partial<CreateTaskInput>, "title" | "placement">;
  addLabel?: string;
  /** Alt+↑/↓ reorders. Default true; turn off for lists not ordered by rank. */
  sortable?: boolean;
  /** Show the focus star on hover. Default true. */
  focusToggle?: boolean;
  /** Extra controls at the end of each open row. */
  renderActions?: (task: TaskView) => React.ReactNode;
  /** A badge at the end of every row, whatever its status (see `TaskRow`'s `badge`). */
  renderBadge?: (task: TaskView) => React.ReactNode;
  /** Lowercased search words to mark in titles. */
  highlight?: readonly string[];
  /** An extra line under each row's meta line (see `TaskRow`'s `detail`). */
  renderDetail?: (task: TaskView) => React.ReactNode;
  /** Extra entries for a task's context menu (see `useTaskMenu`). */
  menuExtra?: (task: TaskView) => MenuEntry[];
  /** Rows are picked up with a hold on touch screens (the week). */
  holdDrags?: boolean;
  className?: string;
  "aria-label"?: string;
};

/**
 * Optimistic, keyboard-driven task list. Every action updates instantly with an undo toast.
 *
 * ```tsx
 * <TaskList tasks={tasks} ctx={{ today, weekStartsOn }} addPlacement={{ kind: "inbox" }} id="inbox" />
 * ```
 */
export function TaskList({
  tasks,
  ctx,
  id: idProp,
  match,
  sort,
  emptyState,
  showDate = true,
  showProject = true,
  hidePeople,
  addPlacement,
  addDefaults,
  addLabel,
  sortable = true,
  focusToggle = true,
  renderActions,
  renderBadge,
  highlight,
  renderDetail,
  menuExtra,
  holdDrags,
  className,
  "aria-label": ariaLabel,
}: TaskListProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const items = useResolvedTasks(tasks, { listId: id, match, sort });
  const actions = useTaskActions(ctx);
  const taskMenu = useTaskMenu(ctx);
  useRememberCtx(ctx);
  const selection = useSelection();
  const [completing, setCompleting] = useState<ReadonlySet<string>>(new Set());
  const [datePickerFor, setDatePickerFor] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const ownsSelection = selection.listId === id;
  const selectedId = ownsSelection ? selection.taskId : null;

  // Keep the selection valid as items come and go; resolve "first/last item" hand-offs from other lists.
  // When the selected row leaves (complete/move/delete), select the row that took its place.
  const prevIdsRef = useRef<string[]>([]);
  useEffect(() => {
    const ids = items.map((t) => t.id);
    const prevIds = prevIdsRef.current;
    prevIdsRef.current = ids;
    if (!ownsSelection) return;
    if (selection.taskId === null) {
      if (ids.length === 0) return;
      const index = selection.index < 0 ? ids.length - 1 : Math.min(selection.index, ids.length - 1);
      select(id, ids[index]!, index);
      return;
    }
    const next = selectionAfterChange(prevIds, ids, selection.taskId, selection.index);
    if (!next) return clearSelection();
    const index = ids.indexOf(next);
    // Also refresh a stale index (rows above were added/removed) so later fallbacks use the real slot.
    if (next !== selection.taskId || index !== selection.index) select(id, next, index);
  }, [items, ownsSelection, selection, id]);

  // Scroll the selected row into view.
  useEffect(() => {
    if (!selectedId) return;
    rootRef.current
      ?.querySelector(`[data-task-row="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  function toggle(task: TaskView) {
    if (task.status !== "open") return void actions.reopen(task);
    if (completing.has(task.id)) return;
    setCompleting((s) => new Set(s).add(task.id));
    setTimeout(() => {
      void actions.complete(task);
      setCompleting((s) => {
        const next = new Set(s);
        next.delete(task.id);
        return next;
      });
    }, COMPLETE_DELAY_MS);
  }

  const selectedIndex = items.findIndex((t) => t.id === selectedId);
  const selected = selectedIndex >= 0 ? items[selectedIndex]! : null;

  /** Whether this list should react to list keys right now. */
  function active() {
    if (listKeysBlocked()) return false;
    const sel = selectionStore.get();
    if (sel.listId === id) return true;
    // Nobody owns a valid selection: the first non-empty list on the page takes J/K.
    const owner = sel.listId && document.querySelector(`[data-task-list="${CSS.escape(sel.listId)}"]`);
    return !owner && listIdsInDom()[0] === id;
  }

  function step(dir: 1 | -1) {
    if (!active()) return;
    if (!selected) {
      if (items.length === 0) return;
      const index = dir === 1 ? 0 : items.length - 1;
      return selectAndFollow(id, items[index]!.id, index);
    }
    const index = selectedIndex + dir;
    if (index >= 0 && index < items.length) return selectAndFollow(id, items[index]!.id, index);
    // Continue in the neighbouring list on the page.
    const lists = listIdsInDom();
    const neighbour = lists[lists.indexOf(id) + dir];
    if (neighbour) select(neighbour, null, dir === 1 ? 0 : -1);
  }

  function selectAndFollow(listId: string, taskId: string, index: number) {
    select(listId, taskId, index);
    // The detail panel follows the selection while it is open.
    if (taskDetail.get().id) taskDetail.open(taskId);
  }

  function onSelected(fn: (task: TaskView) => void) {
    return () => {
      if (!active() || !selected) return;
      fn(selected);
    };
  }

  function reorder(dir: 1 | -1) {
    if (!sortable || !active() || !selected) return;
    moveRow(selectedIndex, selectedIndex + dir);
  }

  function moveRow(index: number, target: number) {
    const to = rankForIndex(items, index, target);
    if (!to) return;
    const from = { beforeId: items[index - 1]?.id ?? null, afterId: items[index + 1]?.id ?? null };
    void actions.reorder(items[index]!, to, from);
  }

  const place = (placement: Placement) => onSelected((task) => void actions.move(task, placement));

  /**
   * "D then 1–7": weekday n of this week (next week once it has passed). D has opened the date
   * picker by then, which counts as a dialog for `active()`, so the picker being open for the
   * selected task (or a D just before) is what lets the digit through.
   */
  const weekday = (n: number): Hotkey => ({
    keys: String(n),
    handler: (e) => {
      if (!selected) return;
      if (datePickerFor !== selected.id && !(followsKey(e, "d") && active())) return;
      setDatePickerFor(null);
      void actions.move(selected, { kind: "date", date: weekdayDate(n, ctx) });
    },
  });

  // useHotkeys prevents the default action of every matching key, so keys with a native meaning
  // (arrows, Enter, Backspace, …) are only bound while this list owns the selection.
  const always: Hotkey[] = [
    { keys: "j", handler: () => step(1) },
    { keys: "k", handler: () => step(-1) },
  ];
  const whenSelected: Hotkey[] = [
    { keys: "arrowdown", handler: () => step(1) },
    { keys: "arrowup", handler: () => step(-1) },
    { keys: "x", handler: onSelected(toggle) },
    { keys: "e", handler: onSelected((task) => taskDetail.open(task.id)) },
    { keys: "t", handler: place({ kind: "today" }) },
    { keys: "y", handler: place({ kind: "tomorrow" }) },
    { keys: "w", handler: place({ kind: "thisWeek" }) },
    { keys: "s", handler: place({ kind: "someday" }) },
    { keys: "i", handler: place({ kind: "inbox" }) },
    { keys: "d", handler: onSelected((task) => setDatePickerFor(task.id)) },
    { keys: "f", handler: onSelected((task) => void actions.toggleFocus(task)) },
    { keys: "p", handler: onSelected((task) => taskDetail.open(task.id, "project")) },
    { keys: "a", handler: onSelected((task) => taskDetail.open(task.id, "people")) },
    { keys: "delete", handler: onSelected((task) => void actions.remove(task)) },
    { keys: "backspace", handler: onSelected((task) => void actions.remove(task)) },
    { keys: "alt+arrowup", handler: () => reorder(-1) },
    { keys: "alt+arrowdown", handler: () => reorder(1) },
    ...[1, 2, 3, 4, 5, 6, 7].map(weekday),
  ];
  // "G T", "G A", …: the second key goes to a place, it doesn't also act on the selected task.
  useEffect(trackKeys, []);
  const notAfterGo = (list: Hotkey[]): Hotkey[] =>
    list.map((hk) => ({
      ...hk,
      handler: (e) => {
        if (!followsGoKey(e)) hk.handler(e);
      },
    }));
  useHotkeys(notAfterGo(ownsSelection ? [...always, ...whenSelected] : always));

  // Enter opens details, but never steals Enter from a focused button, link or field: it is bound
  // here instead of via useHotkeys (which prevents the default of every matching key).
  const openSelectedRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    openSelectedRef.current = () => {
      if (!active() || !selected) return false;
      taskDetail.open(selected.id);
      return true;
    };
  });
  useEffect(() => {
    if (!ownsSelection) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Enter" || e.repeat || e.isComposing || e.defaultPrevented) return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (!enterOpensDetails(document.activeElement, rootRef.current)) return;
      if (openSelectedRef.current()) e.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ownsSelection]);

  return (
    <div className={cn("space-y-0.5", className)}>
      <div
        ref={rootRef}
        role="listbox"
        aria-label={ariaLabel}
        data-task-list={id}
        data-task-count={items.length}
        className="space-y-0.5"
      >
        <AnimatePresence initial={false}>
          {items.map((task, index) => (
            <motion.div
              key={task.id}
              layout="position"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0, transition: { duration: 0.25, ease: "easeInOut" } }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="overflow-hidden"
            >
              <TaskRow
                task={task}
                ctx={ctx}
                selected={task.id === selectedId}
                completing={completing.has(task.id)}
                showDate={showDate}
                showProject={showProject}
                hidePeople={hidePeople}
                onToggle={() => toggle(task)}
                onOpen={() => taskDetail.open(task.id)}
                onSelect={() => select(id, task.id, index)}
                onToggleFocus={focusToggle ? () => void actions.toggleFocus(task) : undefined}
                datePickerOpen={datePickerFor === task.id}
                onDatePickerOpenChange={(open) => setDatePickerFor(open ? task.id : null)}
                onPlace={(p) => void actions.move(task, p)}
                actions={renderActions?.(task)}
                badge={renderBadge?.(task)}
                highlight={highlight}
                detail={renderDetail?.(task)}
                holdDrags={holdDrags}
                menu={({ pickDate }) =>
                  taskMenu(task, {
                    toggle: () => toggle(task),
                    pickDate,
                    order: sortable ? { index, count: items.length, moveTo: (to) => moveRow(index, to) } : undefined,
                    extra: menuExtra?.(task),
                    keys: "list",
                  })
                }
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {items.length === 0 && emptyState}
      {addPlacement && (
        <AddTaskRow actions={actions} listId={id} placement={addPlacement} defaults={addDefaults} label={addLabel} />
      )}
    </div>
  );
}
