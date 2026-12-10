"use client";

import { createContext, useContext, useEffect, useRef } from "react";
import type { TaskActions, TaskListCtx, TaskView } from "@/features/tasks";
import type { StepId } from "../lib/steps";
import type { RunnerData } from "../queries";

/** What a step saves on Next, tagged with its step so a view that is still animating out never commits twice. */
export type StepCommit = { step: StepId; run: () => unknown };

/** Return true when the step handled the key (the engine then ignores it). */
export type StepKeyHandler = (e: KeyboardEvent, typing: boolean) => boolean;

export type RunnerApi = {
  data: RunnerData;
  ctx: TaskListCtx;
  /** Every task of this routine, live (server data + optimistic changes). */
  tasks: TaskView[];
  actions: TaskActions;
  /** Free-form data of this run (persisted in routine_runs.data, so a resumed run keeps it). */
  stepData: Record<string, unknown>;
  setStepData: (patch: Record<string, unknown>) => void;
  next: () => void;
  back: () => void;
  skip: () => void;
  /** Steps register what to save when the user moves on with Next (not with Skip). */
  commitRef: React.RefObject<StepCommit | null>;
  keysRef: React.RefObject<StepKeyHandler | null>;
};

export const RunnerContext = createContext<RunnerApi | null>(null);

export function useRunner() {
  const api = useContext(RunnerContext);
  if (!api) throw new Error("useRunner must be used inside the routine runner");
  return api;
}

/** The step a view was rendered for (stays the same while it animates out). */
export const StepIdContext = createContext<StepId | null>(null);

/** Saves something when the user presses Next on this step. */
export function useStepCommit(commit: () => unknown) {
  const { commitRef } = useRunner();
  const step = useContext(StepIdContext);
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => {
    if (!step) return;
    const entry: StepCommit = { step, run: () => latest.current() };
    commitRef.current = entry;
    return () => {
      if (commitRef.current === entry) commitRef.current = null;
    };
  }, [commitRef, step]);
}

/** Step-specific keys (handled before Enter/S/←/Esc). */
export function useStepKeys(handler: StepKeyHandler) {
  const { keysRef } = useRunner();
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    keysRef.current = (e, typing) => latest.current(e, typing);
    return () => {
      keysRef.current = null;
    };
  }, [keysRef]);
}

/** A typed slot in the run's step data. */
export function useStepValue<T>(key: string, fallback: T): [T, (value: T) => void] {
  const { stepData, setStepData } = useRunner();
  const value = (key in stepData ? stepData[key] : fallback) as T;
  return [value, (v: T) => setStepData({ [key]: v })];
}
