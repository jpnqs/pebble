/**
 * Routine step sequencing. Pure (no React, no server): unit-tested in steps.test.ts.
 *
 * A run's step list is built once when the runner opens, from a snapshot of the user's data,
 * so sorting the inbox empty mid-step never shifts the steps under the user's feet.
 */

export const BUILTIN_KEYS = ["morning", "evening", "weekly", "reset", "inbox", "breathe"] as const;
export type BuiltinKey = (typeof BUILTIN_KEYS)[number];

export function isBuiltinKey(key: string): key is BuiltinKey {
  return (BUILTIN_KEYS as readonly string[]).includes(key);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A routine key is a built-in name or a custom routine's uuid. */
export function isRoutineKey(key: string) {
  return isBuiltinKey(key) || UUID.test(key);
}

export type BuiltinStepId =
  // morning
  | "greeting"
  | "leftovers"
  | "inbox"
  | "fromWeek"
  | "today"
  | "focus"
  | "capacity"
  | "intention"
  // evening
  | "finished"
  | "stillOpen"
  | "brainDump"
  | "reflection"
  | "tomorrow"
  // weekly
  | "wins"
  | "projects"
  | "waiting"
  | "someday"
  | "plan"
  | "weekIntention"
  // reset
  | "breathe"
  | "everything"
  | "pick"
  | "rest"
  // inbox zero
  | "sort"
  // breathe
  | "breathSetup"
  | "breathing"
  // everyone ends here
  | "done";

export type StepId = BuiltinStepId | `check:${string}`;

/** Counts taken when the runner opens; decide which optional steps appear. */
export type StepSnapshot = {
  leftovers: number;
  inbox: number;
  /** Open tasks scheduled today. */
  today: number;
  activeProjects: number;
  waiting: number;
  someday: number;
  /** Next week's tray plus unplanned tasks. */
  plan: number;
  /** This week's tray (no day yet). */
  weekTray: number;
};

export const EMPTY_SNAPSHOT: StepSnapshot = {
  leftovers: 0,
  inbox: 0,
  today: 0,
  activeProjects: 0,
  waiting: 0,
  someday: 0,
  plan: 0,
  weekTray: 0,
};

/** Most things the Reset routine lets you keep on today. */
export const RESET_KEEP_MAX = 3;

export function buildSteps(key: string, snap: StepSnapshot, customSteps: { id: string }[] = []): StepId[] {
  const steps: (StepId | false)[] = (() => {
    switch (key) {
      case "morning": {
        const anything = snap.today + snap.leftovers + snap.inbox > 0;
        return [
          "greeting",
          snap.leftovers > 0 && "leftovers",
          snap.inbox > 0 && "inbox",
          snap.weekTray > 0 && "fromWeek",
          "today",
          anything && "focus",
          anything && "capacity",
          "intention",
        ];
      }
      case "evening":
        return ["finished", snap.today > 0 && "stillOpen", "brainDump", "reflection", "tomorrow"];
      case "weekly":
        return [
          snap.inbox > 0 && "inbox",
          "wins",
          snap.activeProjects > 0 && "projects",
          snap.waiting > 0 && "waiting",
          snap.someday > 0 && "someday",
          // Promoting from Someday adds to next week, so plan whenever either has something.
          snap.plan + snap.someday > 0 && "plan",
          "weekIntention",
        ];
      case "reset": {
        const total = snap.today + snap.leftovers;
        const tooMany = total > RESET_KEEP_MAX;
        return ["breathe", "everything", tooMany && "pick", tooMany && "rest"];
      }
      case "inbox":
        return [snap.inbox > 0 && "sort"];
      case "breathe":
        return ["breathSetup", "breathing"];
      default:
        return customSteps.map((s) => `check:${s.id}` as const);
    }
  })();
  return [...steps.filter((s): s is StepId => Boolean(s)), "done"];
}

/** Where a resumed run continues: the saved step by id if it still exists, else the saved index (clamped). */
export function resumeIndex(steps: StepId[], saved: { currentStep?: number; stepId?: unknown } | null) {
  if (!saved) return 0;
  if (typeof saved.stepId === "string") {
    const byId = steps.indexOf(saved.stepId as StepId);
    if (byId >= 0) return byId;
  }
  const i = saved.currentStep ?? 0;
  // Never resume straight into the closing moment: show the last real step instead.
  return Math.max(0, Math.min(i, steps.length - 2));
}

/** Next/previous index, clamped to the list. */
export function stepTo(steps: StepId[], index: number, dir: 1 | -1) {
  return Math.max(0, Math.min(steps.length - 1, index + dir));
}

/** Where to land after a routine finishes (`from`: where it was started, for routines that go back there). */
export function landingFor(key: string, from = "/routines"): string {
  switch (key) {
    case "weekly":
      return "/week";
    case "inbox":
      return "/inbox";
    case "morning":
    case "evening":
    case "reset":
      return "/today";
    case "breathe":
      return from;
    default:
      return "/routines";
  }
}
