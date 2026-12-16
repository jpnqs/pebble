"use client";

import type { SavedView } from "@/lib/tasks/saved-views";
import { listSavedViews } from "../saved-views-actions";
import { createStore, useStore } from "./create-store";

/**
 * The user's saved All tasks views on this page: seeded by /tasks, loaded when the palette opens
 * elsewhere. `requestSave` lets the palette open the "Save view" field on /tasks.
 */
type State = {
  views: SavedView[] | null;
  saveRequest: number;
  /** The filter query /tasks could save right now (null elsewhere, or when there's nothing new). */
  current: string | null;
};

const store = createStore<State>({ views: null, saveRequest: 0, current: null });
let loading: Promise<void> | null = null;

export const savedViews = {
  get: () => store.get().views,
  set(views: SavedView[]) {
    store.set((s) => ({ ...s, views }));
  },
  /** Loads once per page (the /tasks page seeds it, which makes this a no-op there). */
  load() {
    if (store.get().views !== null) return Promise.resolve();
    loading ??= listSavedViews()
      .then((views) => {
        if (store.get().views === null) savedViews.set(views);
      })
      .catch(() => {})
      .finally(() => {
        loading = null;
      });
    return loading;
  },
  setCurrent(current: string | null) {
    store.set((s) => (s.current === current ? s : { ...s, current }));
  },
  requestSave() {
    store.set((s) => ({ ...s, saveRequest: s.saveRequest + 1 }));
  },
};

export function useSavedViews() {
  return useStore(store);
}
