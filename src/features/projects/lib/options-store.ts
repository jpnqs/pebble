"use client";

/**
 * Client cache of the user's projects (id, name, color, status) for the project picker and the
 * palette. Loaded lazily via the read-only `listProjectOptions` action, refreshed after project
 * mutations and seeded by server-rendered project pages.
 */
import { useEffect, useSyncExternalStore } from "react";
import { listProjectOptions } from "../actions";
import type { ProjectOption } from "./types";

type State = { options: ProjectOption[]; loaded: boolean; loadedAt: number };

/** Reload on use when the cache is older than this. */
const STALE_MS = 60_000;

let state: State = { options: [], loaded: false, loadedAt: 0 };
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const projectOptions = {
  get: () => state,

  /** Load (or reload when stale / forced). Errors keep the previous list. */
  load(force = false) {
    if (!force && state.loaded && Date.now() - state.loadedAt < STALE_MS) return Promise.resolve();
    inflight ??= listProjectOptions()
      .then((options) => set({ options, loaded: true, loadedAt: Date.now() }))
      .catch(() => undefined)
      .finally(() => {
        inflight = null;
      });
    return inflight;
  },

  /** Replace the cache with fresh server data (e.g. from the overview). */
  seed(options: ProjectOption[]) {
    set({ options, loaded: true, loadedAt: Date.now() });
  },

  /** Apply a local change right away (create / rename / status), e.g. before the server answered. */
  upsert(option: ProjectOption) {
    const exists = state.options.some((o) => o.id === option.id);
    set({
      ...state,
      options: exists ? state.options.map((o) => (o.id === option.id ? option : o)) : [...state.options, option],
    });
  },

  remove(id: string) {
    set({ ...state, options: state.options.filter((o) => o.id !== id) });
  },
};

const getSnapshot = () => state;

/** The cached project list; triggers a (stale-aware) load when `autoLoad` is set. */
export function useProjectOptions(autoLoad = true) {
  const s = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => {
    if (autoLoad) void projectOptions.load();
  }, [autoLoad]);
  return s;
}

/** Drop into a server-rendered page to seed the cache with fresh options. */
export function ProjectOptionsSeed({ options }: { options: ProjectOption[] }) {
  const key = JSON.stringify(options);
  useEffect(() => {
    projectOptions.seed(JSON.parse(key) as ProjectOption[]);
  }, [key]);
  return null;
}
