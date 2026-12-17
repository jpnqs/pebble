"use client";

/**
 * List / Board choice per project (kept on this device) and the page-bound offer the palette reads
 * ("Show as board", "Add column"): registered only while a project's tasks are on screen.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { createStore, useStore } from "@/features/tasks/lib/create-store";

export type ProjectView = "list" | "board";

const KEY = (projectId: string) => `pebble.project-view.${projectId}`;
const listeners = new Set<() => void>();

function read(projectId: string): ProjectView {
  try {
    return localStorage.getItem(KEY(projectId)) === "board" ? "board" : "list";
  } catch {
    return "list";
  }
}

export function useProjectView(projectId: string) {
  const view = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      window.addEventListener("storage", l);
      return () => {
        listeners.delete(l);
        window.removeEventListener("storage", l);
      };
    },
    () => read(projectId),
    () => "list" as ProjectView,
  );
  const setView = useCallback(
    (next: ProjectView) => {
      try {
        localStorage.setItem(KEY(projectId), next);
      } catch {
        // Storage can be unavailable (private mode); the choice then lasts until reload.
      }
      listeners.forEach((l) => l());
    },
    [projectId],
  );
  return [view, setView] as const;
}

type Offer = { view: ProjectView; setView: (view: ProjectView) => void; addColumn: (() => void) | null };

const offerStore = createStore<Offer | null>(null);

/** What the palette can do on the project page that is open (null elsewhere). */
export function useBoardOffer() {
  return useStore(offerStore);
}

/** Registers the view switch while mounted. */
export function useRegisterViewOffer(view: ProjectView, setView: (view: ProjectView) => void) {
  useEffect(() => {
    offerStore.set((prev) => ({ view, setView, addColumn: prev?.addColumn ?? null }));
  }, [view, setView]);
  useEffect(() => () => offerStore.set(null), []);
}

/** Registers "Add column" while the board is mounted. */
export function useRegisterAddColumn(addColumn: () => void) {
  useEffect(() => {
    offerStore.set((prev) => (prev ? { ...prev, addColumn } : prev));
    return () => offerStore.set((prev) => (prev ? { ...prev, addColumn: null } : prev));
  }, [addColumn]);
}
