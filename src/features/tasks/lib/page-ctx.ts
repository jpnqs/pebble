"use client";

import { useEffect } from "react";
import { createStore, useStore } from "./create-store";
import type { TaskListCtx } from "./model";

/** The "when" context of the current page, so shell-level UI (detail panel) can act before it loaded its own. */
const pageCtx = createStore<TaskListCtx | null>(null);

export function useRememberCtx(ctx: TaskListCtx) {
  const { today, weekStartsOn } = ctx;
  useEffect(() => {
    pageCtx.set((prev) => (prev?.today === today && prev.weekStartsOn === weekStartsOn ? prev : { today, weekStartsOn }));
  }, [today, weekStartsOn]);
}

export function usePageCtx() {
  return useStore(pageCtx);
}
