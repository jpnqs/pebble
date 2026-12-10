"use client";

/**
 * Page-wide optimistic task state shared by every mounted TaskList and the detail panel.
 *
 * - `overrides`: pending patches per task id (complete, move, rename, …). They are applied on top of
 *   server data until the action settled AND fresh server props arrived (or a short grace period passed).
 * - `created`: drafts for tasks that are being created.
 * - `pools`: the tasks each mounted list received from the server, so a list with a `match` rule
 *   can show a task that currently lives in another list (e.g. Leftovers → Today).
 */
import { useMemo } from "react";
import type { CreatedTask, TaskOverride, TaskView } from "./model";
import { applyOverride } from "./model";
import { createStore, useStore } from "./create-store";

type OverrideEntry = TaskOverride & { pending: number; settledAt: number | null };

type State = {
  overrides: Map<string, OverrideEntry>;
  created: (CreatedTask & { settledAt: number | null })[];
  pools: Map<string, TaskView[]>;
  pool: TaskView[];
};

/** How long a settled change is kept when no fresh server data has arrived yet. */
const GRACE_MS = 4000;

const store = createStore<State>({ overrides: new Map(), created: [], pools: new Map(), pool: [] });
const tempIds = new Map<string, Promise<string | null>>();

function setOverride(id: string, update: (prev: OverrideEntry | undefined) => OverrideEntry | undefined) {
  store.set((s) => {
    const overrides = new Map(s.overrides);
    const next = update(overrides.get(id));
    if (next) overrides.set(id, next);
    else overrides.delete(id);
    return { ...s, overrides };
  });
}

function schedulePrune() {
  setTimeout(() => pruneSettled(GRACE_MS), GRACE_MS + 50);
}

/** Drops settled optimistic state (older than `minAgeMs`): the server data now reflects it. */
export function pruneSettled(minAgeMs = 0) {
  const cutoff = Date.now() - minAgeMs;
  const s = store.get();
  const stale = [...s.overrides].filter(([, e]) => e.pending === 0 && e.settledAt !== null && e.settledAt <= cutoff);
  const createdStale = s.created.filter((c) => c.settledAt !== null && c.settledAt <= cutoff);
  if (stale.length === 0 && createdStale.length === 0) return;
  const overrides = new Map(s.overrides);
  stale.forEach(([id]) => overrides.delete(id));
  store.set({ ...s, overrides, created: s.created.filter((c) => !createdStale.includes(c)) });
}

export const optimistic = {
  /** Apply a patch now; call the returned function once the server action finished. */
  patch(id: string, patch: Partial<TaskView>) {
    setOverride(id, (prev) => ({
      patch: { ...prev?.patch, ...patch },
      removed: prev?.removed,
      pending: (prev?.pending ?? 0) + 1,
      settledAt: null,
    }));
    return (revert?: Partial<TaskView>) => {
      setOverride(id, (prev) =>
        prev
          ? {
              ...prev,
              patch: revert ? { ...prev.patch, ...revert } : prev.patch,
              pending: Math.max(0, prev.pending - 1),
              settledAt: Date.now(),
            }
          : prev,
      );
      schedulePrune();
    };
  },

  /** Hide a task now (delete); the returned function settles (or un-hides when `failed`). */
  remove(id: string) {
    setOverride(id, (prev) => ({
      patch: prev?.patch ?? {},
      removed: true,
      pending: (prev?.pending ?? 0) + 1,
      settledAt: null,
    }));
    return (failed?: boolean) => {
      setOverride(id, (prev) =>
        prev
          ? { ...prev, removed: failed ? false : prev.removed, pending: Math.max(0, prev.pending - 1), settledAt: Date.now() }
          : prev,
      );
      schedulePrune();
    };
  },

  /** Show a deleted task again (undo delete). */
  unremove(id: string) {
    setOverride(id, (prev) => (prev ? { ...prev, removed: false } : prev));
  },

  /** Add a draft row for a task being created; `done` resolves the temp id to the real one. */
  create(entry: CreatedTask, request: Promise<string | null>) {
    store.set((s) => ({ ...s, created: [...s.created, { ...entry, settledAt: null }] }));
    tempIds.set(entry.task.id, request);
    void request.then((realId) => {
      store.set((s) => ({
        ...s,
        created: realId
          ? s.created.map((c) => (c.task.id === entry.task.id ? { ...c, realId, settledAt: Date.now() } : c))
          : s.created.filter((c) => c.task.id !== entry.task.id),
      }));
      schedulePrune();
    });
  },

  /** The server id for a (possibly temporary) task id. */
  async resolveId(id: string) {
    return tempIds.has(id) ? tempIds.get(id)! : id;
  },

  register(listId: string, tasks: TaskView[]) {
    store.set((s) => {
      const pools = new Map(s.pools);
      pools.set(listId, tasks);
      return { ...s, pools, pool: [...pools.values()].flat() };
    });
  },

  unregister(listId: string) {
    store.set((s) => {
      if (!s.pools.has(listId)) return s;
      const pools = new Map(s.pools);
      pools.delete(listId);
      return { ...s, pools, pool: [...pools.values()].flat() };
    });
  },

  /** Current optimistic version of a task known on the page (undefined when unknown or deleted). */
  find(id: string): TaskView | undefined {
    const s = store.get();
    const base = s.pool.find((t) => t.id === id) ?? s.created.find((c) => c.task.id === id)?.task;
    return base ? (applyOverride(base, s.overrides.get(id)) ?? undefined) : undefined;
  },

  /** All tasks known on the page, with optimistic changes applied. */
  all(): TaskView[] {
    const s = store.get();
    const list = [...s.pool, ...s.created.filter((c) => !c.realId).map((c) => c.task)];
    const seen = new Set<string>();
    return list.flatMap((t) => {
      if (seen.has(t.id)) return [];
      seen.add(t.id);
      const next = applyOverride(t, s.overrides.get(t.id));
      return next ? [next] : [];
    });
  },
};

export function useOptimisticState() {
  return useStore(store);
}

/** One task with optimistic changes applied, or undefined if it isn't on the page. */
export function useOptimisticTask(id: string | null) {
  const s = useOptimisticState();
  return useMemo(() => {
    if (!id) return undefined;
    const base = s.pool.find((t) => t.id === id) ?? s.created.find((c) => c.task.id === id)?.task;
    return base ? (applyOverride(base, s.overrides.get(id)) ?? undefined) : undefined;
  }, [s, id]);
}
