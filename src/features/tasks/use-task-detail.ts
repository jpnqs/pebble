"use client";

import { useMemo } from "react";
import { createStore, useStore } from "./lib/create-store";

/**
 * Which part of the detail panel gets focus when it opens. "steps" focuses the add-a-subtask field;
 * "suggestSteps" asks Pebble for steps right away (only when an AI key exists, else like "steps").
 */
export type DetailFocus = "title" | "project" | "people" | "meetings" | "date" | "steps" | "suggestSteps";

type DetailState = { id: string | null; focus: DetailFocus | null; nonce: number };

const detailStore = createStore<DetailState>({ id: null, focus: null, nonce: 0 });

export const taskDetail = {
  open(id: string, focus: DetailFocus | null = null) {
    detailStore.set((s) => ({ id, focus, nonce: s.nonce + 1 }));
  },
  close() {
    detailStore.set((s) => (s.id ? { ...s, id: null, focus: null } : s));
  },
  get: detailStore.get,
};

/**
 * Open the task detail panel from anywhere: `useTaskDetail().open(task.id)` or
 * `open(task.id, "project")` to focus a field. `id` is the open task (or null).
 */
export function useTaskDetail() {
  const state = useStore(detailStore);
  return useMemo(() => ({ ...state, open: taskDetail.open, close: taskDetail.close }), [state]);
}
