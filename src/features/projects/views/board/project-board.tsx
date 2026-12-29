"use client";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { horizontalListSortingStrategy, SortableContext } from "@dnd-kit/sortable";
import { Columns3, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { buddy } from "@/features/buddy/store";
import {
  taskDetail,
  useResolvedTasks,
  useTaskActions,
  useTaskMenu,
  type TaskListCtx,
  type TaskView,
} from "@/features/tasks";
import { followsGoKey, trackKeys } from "@/features/tasks/lib/go-keys";
import { selectionAfterChange } from "@/features/tasks/lib/model";
import { optimistic } from "@/features/tasks/lib/optimistic-store";
import { enterOpensDetails, listIdsInDom, listKeysBlocked, select, selectionStore, useSelection } from "@/features/tasks/lib/selection";
import { useTaskErrorMessage } from "@/features/tasks/use-task-error";
import { useHotkeys, type Hotkey } from "@/lib/keyboard/use-hotkeys";
import { setBoardColumn } from "@/server/tasks/actions";
import {
  addBoardColumn,
  deleteBoardColumn,
  ensureBoardColumns,
  renameBoardColumn,
  reorderBoardColumns,
  restoreBoardColumn,
  setDoneBoardColumn,
  type BoardResult,
} from "../../board-actions";
import {
  columnFor,
  DONE_VISIBLE,
  deleteVerdict,
  groupByColumn,
  MAX_COLUMNS,
  neighbour,
  reorderColumns,
  restorableColumn,
  setDoneColumn,
  sortColumns,
  statusAfterMove,
  type BoardColumn,
} from "../../lib/board";
import { useRegisterAddColumn } from "../../lib/board-view";
import { CardFace } from "./board-card";
import { BoardColumnView, RenameInput, type ColumnHandlers } from "./board-column";

/** `behavior` for scrolling that respects the user's reduced-motion setting. */
const scrollBehavior = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/**
 * Moves of one card run one after the other, so quick successive moves (or an undo right after a move)
 * reach the server in the order they were made and the last one wins, like on screen.
 */
const moveChains = new Map<string, Promise<unknown>>();
function enqueue<T>(taskId: string, run: () => Promise<T>): Promise<T> {
  const result = (moveChains.get(taskId) ?? Promise.resolve()).then(run, run);
  moveChains.set(taskId, result.catch(() => {}));
  return result;
}

/** A moved card re-mounts in its new column: bring keyboard focus along instead of dropping it on <body>. */
function followFocus(boardId: string, taskId: string) {
  const root = document.querySelector(`[data-task-list="${CSS.escape(boardId)}"]`);
  // Focus is on the card, or in its menu (which renders outside the board).
  const here = document.activeElement;
  if (!root?.contains(here) && !here?.closest('[role="menu"]')) return;
  window.setTimeout(() => {
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected) return;
    root?.querySelector<HTMLElement>(`[data-task-row="${CSS.escape(taskId)}"] [data-card-open]`)?.focus({ preventScroll: true });
  }, 80);
}

const noopSubscribe = () => () => {};
function useMounted() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

/** Pointer first for cards (the column under the cursor); columns sort by centre. */
const collisionDetection: CollisionDetection = (args) => {
  if (args.active.data.current?.type === "column") return closestCenter(args);
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

/**
 * Kanban view of a project: one column per `project_columns` row, open tasks in their column (or the
 * first open column), finished tasks in the done column. Moves are optimistic with an undo toast;
 * the done column completes a task and dragging one out reopens it.
 */
export function ProjectBoard({
  projectId,
  open,
  done,
  doneTotal,
  columns: initialColumns,
  ctx,
}: {
  projectId: string;
  /** Every open top-level task of the project (including ones waiting on someone). */
  open: TaskView[];
  done: TaskView[];
  /** Finished tasks the project has in all; `done` may hold only the latest. */
  doneTotal: number;
  columns: BoardColumn[];
  ctx: TaskListCtx;
}) {
  const t = useTranslations("projects.board");
  const taskError = useTaskErrorMessage();
  const actions = useTaskActions(ctx);
  const taskMenu = useTaskMenu(ctx);
  const mounted = useMounted();
  const router = useRouter();
  const dndId = useId();
  const boardId = `board:${projectId}`;
  const openListId = `board-open:${projectId}`;

  // ── Columns (local copy that adopts fresh server data) ──
  const [columns, setColumns] = useState(() => sortColumns(initialColumns));
  const [synced, setSynced] = useState(initialColumns);
  if (initialColumns !== synced && JSON.stringify(initialColumns) !== JSON.stringify(synced)) {
    setSynced(initialColumns);
    setColumns(sortColumns(initialColumns));
  }
  const [addingColumn, setAddingColumn] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const refocusAdd = useRef(false);
  useEffect(() => {
    if (!addingColumn && refocusAdd.current) {
      refocusAdd.current = false;
      addButton.current?.focus();
    }
  }, [addingColumn]);

  // A project's first board gets its default columns now.
  const ensuring = useRef(false);
  useEffect(() => {
    if (columns.length > 0 || ensuring.current) return;
    ensuring.current = true;
    void ensureBoardColumns(projectId).then((res) => {
      ensuring.current = false;
      if (res.ok) setColumns(res.data);
      else toast.error(t("errors.generic"));
    });
  }, [columns.length, projectId, t]);

  const openAddColumn = useCallback(() => {
    if (columns.length >= MAX_COLUMNS) return void toast.error(t("errors.tooMany"));
    setAddingColumn(true);
  }, [columns.length, t]);
  useRegisterAddColumn(openAddColumn);

  const columnError = (res: Extract<BoardResult<unknown>, { ok: false }>) => {
    const key =
      res.error === "last_column" ? "lastColumn" : res.error === "done_column" ? "doneColumn" : res.error === "too_many" ? "tooMany" : null;
    toast.error(key ? t(`errors.${key}`) : taskError({ error: res.error }));
    // Something else changed the board (a column or project was deleted elsewhere): show what is really there.
    if (res.error === "not_found" || res.error === "invalid" || res.error === "conflict") router.refresh();
  };

  // ── Tasks ──
  const matchOpen = useCallback((task: TaskView) => task.projectId === projectId && task.status === "open", [projectId]);
  const matchDone = useCallback((task: TaskView) => task.projectId === projectId && task.status === "done", [projectId]);
  const liveOpen = useResolvedTasks(open, { listId: openListId, match: matchOpen });
  const liveDoneRaw = useResolvedTasks(done, { listId: `board-done:${projectId}`, match: matchDone });
  const liveDone = useMemo(
    () => [...liveDoneRaw].sort((a, b) => +new Date(b.completedAt ?? 0) - +new Date(a.completedAt ?? 0)),
    [liveDoneRaw],
  );
  const groups = useMemo(() => groupByColumn([...liveOpen, ...liveDone], columns), [liveOpen, liveDone, columns]);

  // ── Selection (shares the list selection, so task lists on the page stay out of the way) ──
  const selection = useSelection();
  const owns = selection.listId === boardId;
  const selectedId = owns ? selection.taskId : null;
  const rootRef = useRef<HTMLDivElement>(null);
  const sortedColumns = columns;
  const flat = useMemo(
    () => sortedColumns.flatMap((c) => (groups.get(c.id) ?? []).slice(0, c.isDone ? DONE_VISIBLE : undefined)),
    [sortedColumns, groups],
  );
  const flatIds = useMemo(() => flat.map((x) => x.id), [flat]);
  const prevIdsRef = useRef<string[]>([]);

  useEffect(() => {
    const prev = prevIdsRef.current;
    prevIdsRef.current = flatIds;
    if (!owns) return;
    if (selection.taskId === null) {
      if (flatIds.length === 0) return;
      const index = selection.index < 0 ? flatIds.length - 1 : Math.min(selection.index, flatIds.length - 1);
      select(boardId, flatIds[index]!, index);
      return;
    }
    const next = selectionAfterChange(prev, flatIds, selection.taskId, selection.index);
    if (!next) return void selectionStore.set({ listId: null, taskId: null, index: 0 });
    const index = flatIds.indexOf(next);
    if (next !== selection.taskId || index !== selection.index) select(boardId, next, index);
  }, [flatIds, owns, selection, boardId]);

  useEffect(() => {
    if (!selectedId) return;
    rootRef.current
      ?.querySelector(`[data-task-row="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: scrollBehavior() });
  }, [selectedId]);

  // ── Moving a card ──
  const moveTo = useCallback(
    async (task: TaskView, column: BoardColumn) => {
      const from = columnFor(task, columns);
      if (from === column.id) return;
      const status = statusAfterMove(task, column);
      // Undo goes back to a column of this board; a foreign or deleted one means "no column".
      const prev = { boardColumnId: restorableColumn(task, columns), status: task.status, completedAt: task.completedAt };
      const patch: Partial<TaskView> = {
        boardColumnId: column.id,
        ...(status ? { status, completedAt: status === "done" ? new Date() : null } : {}),
      };
      followFocus(boardId, task.id);
      const settle = optimistic.patch(task.id, patch);
      if (status === "done") buddy.celebrate();
      const id = await optimistic.resolveId(task.id);
      const res = id ? await enqueue(id, () => setBoardColumn(id, column.id)) : null;
      if (!res || !res.ok) {
        const failure = res ?? "not_found";
        const gone = !res || res.error === "not_found";
        toast.error(gone ? t("errors.gone") : taskError(failure));
        settle({ ...prev, boardColumnId: task.boardColumnId });
        if (!res || res.error === "not_found" || res.error === "invalid") router.refresh();
        return;
      }
      settle();
      if (res.data.occurrence?.removedId) optimistic.remove(res.data.occurrence.removedId)();
      const message =
        status === "done"
          ? t("toast.completed")
          : status === "open"
            ? t("toast.reopened", { column: column.name })
            : t("toast.movedTo", { column: column.name });
      toast(message, {
        action: {
          label: t("toast.undo"),
          onClick: async () => {
            const back = optimistic.patch(task.id, prev);
            const undone = await enqueue(id!, () =>
              setBoardColumn(id!, prev.boardColumnId, {
                status: prev.status === "done" ? "done" : "open",
                ...(prev.status === "done" && prev.completedAt ? { completedAt: new Date(prev.completedAt).toISOString() } : {}),
              }),
            );
            if (!undone.ok) {
              toast.error(taskError(undone));
              return back(patch);
            }
            back();
            if (undone.data.occurrence?.removedId) optimistic.remove(undone.data.occurrence.removedId)();
          },
        },
      });
    },
    [boardId, columns, router, t, taskError],
  );

  // ── Column changes ──
  const saveOrder = useCallback(
    async (next: BoardColumn[], before: BoardColumn[]) => {
      setColumns(next);
      const res = await reorderBoardColumns(projectId, next.map((c) => c.id));
      if (!res.ok) {
        setColumns(before);
        columnError(res);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectId],
  );

  const handlers: ColumnHandlers = {
    async rename(column, name) {
      const before = columns;
      setColumns(columns.map((c) => (c.id === column.id ? { ...c, name } : c)));
      const res = await renameBoardColumn(column.id, name);
      if (!res.ok) {
        setColumns(before);
        columnError(res);
      } else setColumns((cur) => cur.map((c) => (c.id === column.id ? res.data : c)));
    },
    step(column, dir) {
      const index = columns.findIndex((c) => c.id === column.id);
      const to = index + dir;
      if (index === -1 || to < 0 || to >= columns.length) return;
      void saveOrder(reorderColumns(columns, column.id, to), columns);
    },
    async makeDone(column) {
      const before = columns;
      const previousDone = columns.find((c) => c.isDone);
      setColumns(setDoneColumn(columns, column.id));
      const res = await setDoneBoardColumn(column.id);
      if (!res.ok) {
        setColumns(before);
        return columnError(res);
      }
      setColumns(res.data);
      toast(t("toast.doneSet", { name: column.name }), {
        action: {
          label: t("toast.undo"),
          onClick: async () => {
            if (!previousDone) return;
            const back = await setDoneBoardColumn(previousDone.id);
            if (back.ok) setColumns(back.data);
            else columnError(back);
          },
        },
      });
    },
    async remove(column) {
      const verdict = deleteVerdict(columns, column.id);
      if (!verdict.ok) return toast.error(t(verdict.reason === "done" ? "errors.doneColumn" : "errors.lastColumn"));
      const before = columns;
      setColumns(columns.filter((c) => c.id !== column.id).map((c, position) => ({ ...c, position })));
      const res = await deleteBoardColumn(column.id);
      if (!res.ok) {
        setColumns(before);
        return columnError(res);
      }
      setColumns(res.data.columns);
      // The column's own menu is gone: hand focus to the column that took its cards.
      window.setTimeout(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        rootRef.current
          ?.querySelector<HTMLElement>(`[data-board-column="${CSS.escape(res.data.fallbackId)}"] header button[aria-haspopup]`)
          ?.focus();
      }, 80);
      const { column: removed, movedTaskIds } = res.data;
      toast(t("toast.columnDeleted"), {
        action: {
          label: t("toast.undo"),
          onClick: async () => {
            const back = await restoreBoardColumn(removed, projectId, movedTaskIds);
            if (back.ok) setColumns(back.data);
            else columnError(back);
          },
        },
      });
    },
    addTask(column, title) {
      void actions.create({ title, placement: { kind: "anytime" }, projectId, boardColumnId: column.id }, openListId);
    },
    open(task) {
      select(boardId, task.id, flatIds.indexOf(task.id));
      taskDetail.open(task.id);
    },
    highlight: (task) => select(boardId, task.id, flatIds.indexOf(task.id)),
    menu: (task, column) =>
      taskMenu(task, {
        toggle: () => toggleDone(task),
        keys: ["enter", "x"],
        extra: [
          {
            id: "column",
            label: t("moveTo"),
            icon: Columns3,
            items: columns.map((c) => ({ id: c.id, label: c.name, checked: c.id === column.id, onSelect: () => void moveTo(task, c) })),
          },
        ],
      }),
  };

  /** Finished cards go back to the first open column, open ones to the done column. */
  function toggleDone(task: TaskView) {
    const target = columns.find((c) => (task.status === "done" ? !c.isDone : c.isDone));
    if (target) void moveTo(task, target);
  }

  async function addColumn(name: string | null, byKey: boolean) {
    refocusAdd.current = byKey;
    setAddingColumn(false);
    if (!name) return;
    const res = await addBoardColumn(projectId, name);
    if (res.ok) setColumns(res.data);
    else columnError(res);
  }

  // ── Drag and drop ──
  const [dragging, setDragging] = useState<TaskView | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 280, tolerance: 8 } }),
  );
  const name = (id: string | number | undefined) => columns.find((c) => c.id === id)?.name ?? "";
  const announcements: Announcements = {
    onDragStart: ({ active }) => t("drag.picked", { title: (active.data.current?.task as TaskView | undefined)?.title ?? name(active.id) }),
    onDragOver: ({ over }) => (over ? t("drag.over", { target: name(over.id) }) : ""),
    onDragEnd: ({ over }) => (over ? t("drag.dropped", { target: name(over.id) }) : t("drag.cancelled")),
    onDragCancel: () => t("drag.cancelled"),
  };

  function onDragStart(event: DragStartEvent) {
    setDragging((event.active.data.current?.task as TaskView | undefined) ?? null);
  }

  function onDragEnd(event: DragEndEvent) {
    setDragging(null);
    const { active, over } = event;
    if (!over) return;
    if (active.data.current?.type === "column") {
      if (over.id === active.id) return;
      const to = columns.findIndex((c) => c.id === over.id);
      if (to !== -1) void saveOrder(reorderColumns(columns, String(active.id), to), columns);
      return;
    }
    const task = active.data.current?.task as TaskView | undefined;
    const column = columns.find((c) => c.id === over.id);
    if (task && column) void moveTo(task, column);
  }

  // ── Keyboard ──
  function active() {
    if (listKeysBlocked()) return false;
    const sel = selectionStore.get();
    if (sel.listId === boardId) return true;
    const owner = sel.listId && document.querySelector(`[data-task-list="${CSS.escape(sel.listId)}"]`);
    return !owner && listIdsInDom()[0] === boardId;
  }

  const selectedTask = flat.find((x) => x.id === selectedId) ?? null;
  const selectedColumnIndex = selectedTask ? sortedColumns.findIndex((c) => c.id === columnFor(selectedTask, columns)) : -1;

  function choose(task: TaskView) {
    select(boardId, task.id, flatIds.indexOf(task.id));
    if (taskDetail.get().id) taskDetail.open(task.id);
  }

  function stepFlat(dir: 1 | -1) {
    if (!active() || flat.length === 0) return;
    if (!selectedTask) return choose(flat[dir === 1 ? 0 : flat.length - 1]!);
    const next = flat[flatIds.indexOf(selectedTask.id) + dir];
    if (next) choose(next);
  }

  function stepVertical(dir: 1 | -1) {
    if (!active() || !selectedTask) return;
    const list = groups.get(sortedColumns[selectedColumnIndex]!.id) ?? [];
    const next = list[list.indexOf(selectedTask) + dir];
    if (next && flatIds.includes(next.id)) choose(next);
  }

  function stepHorizontal(dir: 1 | -1) {
    if (!active() || !selectedTask) return;
    const row = (groups.get(sortedColumns[selectedColumnIndex]!.id) ?? []).indexOf(selectedTask);
    for (let i = selectedColumnIndex + dir; i >= 0 && i < sortedColumns.length; i += dir) {
      const list = (groups.get(sortedColumns[i]!.id) ?? []).filter((x) => flatIds.includes(x.id));
      if (list.length) return choose(list[Math.min(row, list.length - 1)]!);
    }
  }

  function shiftCard(dir: 1 | -1) {
    if (!active() || !selectedTask) return;
    const target = neighbour(columns, columnFor(selectedTask, columns) ?? "", dir);
    if (target) void moveTo(selectedTask, target);
  }

  useEffect(trackKeys, []);
  const guard = (list: Hotkey[]): Hotkey[] =>
    list.map((hk) => ({ ...hk, handler: (e) => !followsGoKey(e) && hk.handler(e) }));
  useHotkeys(
    guard([
      { keys: "j", handler: () => stepFlat(1) },
      { keys: "k", handler: () => stepFlat(-1) },
      ...(selectedTask
        ? [
            { keys: "arrowdown", handler: () => stepVertical(1) },
            { keys: "arrowup", handler: () => stepVertical(-1) },
            // The Shift variants come first: a plain arrow also matches with Shift held.
            { keys: "shift+arrowright", handler: () => shiftCard(1) },
            { keys: "shift+arrowleft", handler: () => shiftCard(-1) },
            { keys: "arrowright", handler: () => stepHorizontal(1) },
            { keys: "arrowleft", handler: () => stepHorizontal(-1) },
            {
              keys: "x",
              handler: () => {
                if (active()) toggleDone(selectedTask);
              },
            },
            { keys: "e", handler: () => active() && taskDetail.open(selectedTask.id) },
          ]
        : []),
    ]),
  );

  // Enter opens the selected card unless a button, link or field has focus (it handles Enter itself).
  const openSelectedRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    openSelectedRef.current = () => {
      if (!active() || !selectedTask) return false;
      taskDetail.open(selectedTask.id);
      return true;
    };
  });
  useEffect(() => {
    if (!owns) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Enter" || e.repeat || e.isComposing || e.defaultPrevented) return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (!enterOpensDetails(document.activeElement, rootRef.current)) return;
      if (openSelectedRef.current()) e.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [owns]);

  if (columns.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{t("loading")}</p>;
  }

  const columnIds = columns.map((c) => c.id);

  return (
    <div ref={rootRef} data-task-list={boardId} data-task-count={flat.length}>
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={collisionDetection}
        accessibility={{ announcements, screenReaderInstructions: { draggable: t("drag.instructions") } }}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
      >
        <SortableContext items={columnIds} strategy={horizontalListSortingStrategy}>
          <div className="-mx-4 flex snap-x snap-mandatory items-stretch gap-3 overflow-x-auto scroll-px-4 px-4 pb-3 md:-mx-8 md:snap-none md:gap-4 md:px-8 md:[&::-webkit-scrollbar-track]:mx-8">
            {columns.map((column) => (
              <BoardColumnView
                key={column.id}
                column={column}
                columns={columns}
                tasks={groups.get(column.id) ?? []}
                ctx={ctx}
                selectedId={selectedId}
                handlers={handlers}
                total={column.isDone ? (groups.get(column.id) ?? []).length + Math.max(0, doneTotal - done.length) : undefined}
                showAdd={!column.isDone}
              />
            ))}
            <div className="w-[82vw] max-w-72 shrink-0 snap-start md:w-44">
              {addingColumn ? (
                <div className="flex rounded-2xl bg-muted/50 p-2">
                  <RenameInput label={t("columnName")} placeholder={t("columnPlaceholder")} onDone={(n, byKey) => void addColumn(n, byKey)} />
                </div>
              ) : (
                <button
                  ref={addButton}
                  type="button"
                  onClick={openAddColumn}
                  aria-disabled={columns.length >= MAX_COLUMNS}
                  className="flex min-h-11 w-full items-center gap-1.5 rounded-2xl border border-dashed px-3 text-sm text-muted-foreground outline-none transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
                >
                  <Plus className="size-4" />
                  {t("addColumn")}
                </button>
              )}
            </div>
          </div>
        </SortableContext>
        {mounted &&
          createPortal(
            <DragOverlay dropAnimation={null}>
              {dragging ? (
                <div className="w-full rotate-1 cursor-grabbing">
                  <CardFace
                    task={dragging}
                    ctx={ctx}
                    selected={false}
                    onOpen={() => {}}
                  />
                </div>
              ) : null}
            </DragOverlay>,
            document.body,
          )}
      </DndContext>
    </div>
  );
}
