"use client";

import { ArrowLeft, Pause } from "lucide-react";
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { taskDetail, useResolvedTasks, useTaskActions, type TaskView } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { beginRun, completeRun, saveRunProgress } from "../actions";
import { snapshotOf } from "../lib/pool";
import { buildSteps, resumeIndex, stepTo, type StepId } from "../lib/steps";
import type { RunnerData } from "../queries";
import { RunnerContext, type RunnerApi, type StepCommit, type StepKeyHandler } from "./context";
import { StepView } from "./step-view";
import { KeyCap } from "./ui";
import { buddy } from "@/features/buddy/store";

const everything = () => true;

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * The routine engine: one step at a time, progress dots, gentle motion, keyboard flow
 * (Enter next · Shift+Enter / ← back · S skip · Esc pause), progress saved to routine_runs.
 */
export function RoutineRunner({ data, returnTo }: { data: RunnerData; returnTo: string }) {
  const t = useTranslations("routines");
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const ctx = useMemo(() => ({ today: data.ctx.today, weekStartsOn: data.ctx.weekStartsOn }), [data.ctx]);
  const actions = useTaskActions(ctx);
  const tasks = useResolvedTasks(data.tasks, { listId: `routine:${data.key}`, match: everything, sort: "none" });

  // The step list is fixed when the runner opens (see lib/steps.ts).
  const [steps] = useState<StepId[]>(() =>
    buildSteps(
      data.key,
      snapshotOf(data.tasks, { today: data.ctx.today, weekStart: data.ctx.weekStart }, { activeProjects: data.projects.length }),
      data.custom?.steps,
    ),
  );
  const [index, setIndex] = useState(() => resumeIndex(steps, data.run ? { ...data.run, stepId: data.run.data.stepId } : null));
  const [direction, setDirection] = useState<1 | -1>(1);
  const [stepData, setStepDataState] = useState<Record<string, unknown>>(() => data.run?.data ?? {});
  const step = steps[index]!;
  const isDone = step === "done";

  // ── Persistence ────────────────────────────────────────────────────────────
  const runId = useRef<Promise<string | null> | null>(null);
  const getRunId = useCallback(() => {
    runId.current ??= data.run
      ? Promise.resolve(data.run.id)
      : beginRun(data.key).then((res) => (res.ok ? res.data.id : null));
    return runId.current;
  }, [data.key, data.run]);

  const latest = useRef({ index, stepData, steps });
  useEffect(() => {
    latest.current = { index, stepData, steps };
  });

  const save = useCallback(async () => {
    const id = await getRunId();
    if (!id) return;
    const { index: i, stepData: d, steps: s } = latest.current;
    if (s[i] === "done") return;
    const res = await saveRunProgress(id, { currentStep: i, data: { ...d, stepId: s[i] } });
    if (!res.ok) toast.error(t("runner.saveError"));
  }, [getRunId, t]);

  // Start (or resume) the run right away, and save on every step change.
  useEffect(() => {
    void getRunId();
  }, [getRunId]);
  useEffect(() => {
    if (index > 0 || data.run) void save();
  }, [index, save, data.run]);
  // Typing is saved shortly after it pauses.
  useEffect(() => {
    const timer = setTimeout(() => void save(), 1200);
    return () => clearTimeout(timer);
  }, [stepData, save]);

  const setStepData = useCallback((patch: Record<string, unknown>) => {
    setStepDataState((d) => ({ ...d, ...patch }));
  }, []);

  // ── Navigation ─────────────────────────────────────────────────────────────
  const commitRef = useRef<StepCommit | null>(null);
  const keysRef = useRef<StepKeyHandler | null>(null);
  const busy = useRef(false);

  /** Runs the on-screen step's "save on Next" (never one of a view that is still animating out). */
  const commitCurrent = useCallback(async () => {
    const { steps: s, index: i, stepData: d } = latest.current;
    const current = s[i]!;
    if (commitRef.current?.step === current) await commitRef.current.run();
    // Next on a checklist item checks it, even if its view hasn't finished mounting yet.
    if (current.startsWith("check:")) {
      const id = current.slice("check:".length);
      const checked = Array.isArray(d.checked) ? (d.checked as string[]) : [];
      if (!checked.includes(id)) setStepData({ checked: [...checked, id] });
    }
  }, [setStepData]);

  const go = useCallback(
    async (dir: 1 | -1, commit: boolean) => {
      if (busy.current) return;
      busy.current = true;
      try {
        if (commit) await commitCurrent();
        setDirection(dir);
        setIndex((i) => stepTo(latest.current.steps, i, dir));
      } finally {
        busy.current = false;
      }
    },
    [commitCurrent],
  );
  const next = useCallback(() => void go(1, true), [go]);
  const skip = useCallback(() => void go(1, false), [go]);
  const back = useCallback(() => void go(-1, false), [go]);

  const pause = useCallback(async () => {
    const current = latest.current.steps[latest.current.index];
    if (commitRef.current?.step === current) await commitRef.current.run();
    await save();
    toast(t("runner.paused"));
    router.push(returnTo);
  }, [router, returnTo, save, t]);

  // Reaching the closing moment completes the run.
  const completed = useRef(false);
  useEffect(() => {
    if (!isDone || completed.current) return;
    completed.current = true;
    buddy.celebrate(true);
    void (async () => {
      const id = await getRunId();
      if (!id) return;
      const res = await completeRun(id, { ...latest.current.stepData, stepId: "done" });
      if (!res.ok) toast.error(t("runner.saveError"));
    })();
  }, [isDone, getRunId, t]);

  // ── Keyboard ───────────────────────────────────────────────────────────────
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.repeat || e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // The task detail panel or a dialog/popover owns the keyboard while open.
      if (taskDetail.get().id || document.querySelector("[role=dialog][data-state=open]")) return;
      const typing = isTypingTarget(e.target);

      if (keysRef.current?.(e, typing)) {
        e.preventDefault();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        void pause();
        return;
      }
      if (isDone) return;
      if (e.key === "Enter") {
        // A button/link focused with the keyboard reacts to Enter itself (pointer clicks blur, see below).
        const el = e.target as HTMLElement | null;
        if (!e.shiftKey && el && ["BUTTON", "A"].includes(el.tagName)) return;
        e.preventDefault();
        if (e.shiftKey) back();
        else next();
        return;
      }
      if (typing) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        back();
      } else if (e.key.toLowerCase() === "s" && !e.shiftKey) {
        e.preventDefault();
        skip();
      }
    }
    // After a pointer click, give focus back to the page so Enter keeps meaning "Next".
    function onPointerUp(e: PointerEvent) {
      const button = (e.target as HTMLElement | null)?.closest("button");
      if (!button || button.hasAttribute("aria-haspopup") || button.closest("[role=dialog]")) return;
      setTimeout(() => {
        if (document.activeElement === button) button.blur();
      }, 0);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [back, isDone, next, pause, skip]);

  const api: RunnerApi = {
    data,
    ctx,
    tasks: tasks as TaskView[],
    actions,
    stepData,
    setStepData,
    next,
    back,
    skip,
    commitRef,
    keysRef,
  };

  const name = data.custom?.name ?? t(`names.${data.key as "morning"}`);
  const dots = steps.filter((s) => s !== "done");

  return (
    <RunnerContext.Provider value={api}>
      {/* With reduced motion on, every step's springs, swipes and pops fade instead of moving. */}
      <MotionConfig reducedMotion="user">
        <div className="flex min-h-dvh flex-col overflow-x-clip">
          <header className="sticky top-0 z-10 grid grid-cols-[1fr_auto_1fr] items-center gap-3 bg-background/80 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 backdrop-blur md:px-8 md:pt-6">
            <div className="flex min-w-0 items-center gap-2">
              {!isDone && (
                <Button variant="ghost" size="sm" onClick={() => void pause()} className="h-10 gap-2 text-muted-foreground md:h-8">
                  <Pause className="size-3.5" />
                  <span className="hidden sm:inline">{t("runner.pause")}</span>
                  <KeyCap>Esc</KeyCap>
                </Button>
              )}
              <span className="hidden truncate text-sm text-muted-foreground lg:inline">{name}</span>
            </div>
            <ProgressDots count={dots.length} index={Math.min(index, dots.length)} done={isDone} label={t("runner.progress", { step: Math.min(index + 1, dots.length), total: dots.length })} />
            <div />
          </header>

          <main className="flex flex-1 flex-col items-center px-5 pt-6 pb-36 md:justify-center md:pt-4 md:pb-24">
            <div className="w-full max-w-xl">
              <AnimatePresence mode="wait" initial={false} custom={direction}>
                <motion.div
                  key={step}
                  custom={direction}
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: direction * 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: direction * -12 }}
                  transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                >
                  <StepView step={step} returnTo={returnTo} />
                </motion.div>
              </AnimatePresence>
            </div>
          </main>

          {!isDone && <ActionBar step={step} index={index} onBack={back} onSkip={skip} onNext={next} />}
        </div>
      </MotionConfig>
    </RunnerContext.Provider>
  );
}

function ProgressDots({ count, index, done, label }: { count: number; index: number; done: boolean; label: string }) {
  if (count <= 1) return <div />;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={1} aria-valuemax={count} aria-valuenow={index + 1} className="flex items-center gap-1.5">
      {Array.from({ length: count }, (_, i) => (
        <motion.span
          key={i}
          initial={false}
          animate={{ width: i === index && !done ? 18 : 6, opacity: i < index || done ? 0.9 : i === index ? 1 : 0.35 }}
          transition={{ type: "spring", stiffness: 260, damping: 26 }}
          className={cn("h-1.5 rounded-full", i <= index || done ? "bg-primary" : "bg-muted-foreground/40")}
        />
      ))}
    </div>
  );
}

/** Desktop: quiet key hints. Mobile: a sticky bottom bar with big tap targets. */
function ActionBar({
  step,
  index,
  onBack,
  onSkip,
  onNext,
}: {
  step: StepId;
  index: number;
  onBack: () => void;
  onSkip: () => void;
  onNext: () => void;
}) {
  const t = useTranslations("routines.runner");
  const primary =
    step === "greeting" || step === "breathe" || step === "breathSetup" ? t("begin") : step === "breathing" ? t("finish") : t("next");
  return (
    <footer data-runner-footer className="fixed inset-x-0 bottom-0 z-10 border-t border-border/50 bg-background/90 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] backdrop-blur md:border-0 md:bg-transparent md:pb-6 md:backdrop-blur-none">
      <div className="mx-auto flex w-full max-w-xl items-center gap-2">
        <Button
          variant="ghost"
          onClick={onBack}
          disabled={index === 0}
          className="h-12 gap-2 px-4 text-muted-foreground md:h-9"
          aria-label={t("back")}
        >
          <ArrowLeft className="size-4" />
          <span className="hidden md:inline">{t("back")}</span>
          <KeyCap>⇧↵</KeyCap>
        </Button>
        <div className="flex-1" />
        <Button variant="ghost" onClick={onSkip} className="h-12 gap-2 px-4 text-muted-foreground md:h-9">
          {t("skip")}
          {/* In the inbox sorter, S means "Someday". */}
          {step !== "inbox" && step !== "sort" && <KeyCap>S</KeyCap>}
        </Button>
        <Button onClick={onNext} className="h-12 min-w-32 gap-2 rounded-2xl px-6 text-base md:h-10 md:min-w-28 md:rounded-xl md:text-sm">
          {primary}
          <KeyCap className="bg-primary-foreground/20 text-primary-foreground">↵</KeyCap>
        </Button>
      </div>
    </footer>
  );
}
