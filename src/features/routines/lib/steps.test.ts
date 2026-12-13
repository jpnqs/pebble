import { describe, expect, it } from "vitest";
import { buildSteps, EMPTY_SNAPSHOT, isRoutineKey, landingFor, resumeIndex, stepTo, type StepSnapshot } from "./steps";

const snap = (extra: Partial<StepSnapshot> = {}): StepSnapshot => ({ ...EMPTY_SNAPSHOT, ...extra });

describe("buildSteps", () => {
  it("morning skips leftovers, inbox, focus and capacity when there is nothing to sort", () => {
    expect(buildSteps("morning", snap())).toEqual(["greeting", "today", "intention", "done"]);
  });

  it("morning includes every step when there is something everywhere", () => {
    expect(buildSteps("morning", snap({ leftovers: 2, inbox: 1, weekTray: 2, today: 3 }))).toEqual([
      "greeting",
      "leftovers",
      "inbox",
      "fromWeek",
      "today",
      "focus",
      "capacity",
      "intention",
      "done",
    ]);
  });

  it("morning skips the inbox sort automatically when the inbox is empty", () => {
    expect(buildSteps("morning", snap({ today: 1 }))).not.toContain("inbox");
  });

  it("evening only asks about open tasks when some are left", () => {
    expect(buildSteps("evening", snap())).toEqual(["finished", "brainDump", "reflection", "tomorrow", "done"]);
    expect(buildSteps("evening", snap({ today: 2 }))).toContain("stillOpen");
  });

  it("weekly includes only steps with something to look at", () => {
    expect(buildSteps("weekly", snap())).toEqual(["wins", "weekIntention", "done"]);
    expect(buildSteps("weekly", snap({ inbox: 1, activeProjects: 2, waiting: 1, someday: 3 }))).toEqual([
      "inbox",
      "wins",
      "projects",
      "waiting",
      "someday",
      "plan",
      "weekIntention",
      "done",
    ]);
  });

  it("reset only asks to pick when there are more than three things", () => {
    expect(buildSteps("reset", snap({ today: 2, leftovers: 1 }))).toEqual(["breathe", "everything", "done"]);
    expect(buildSteps("reset", snap({ today: 3, leftovers: 1 }))).toEqual(["breathe", "everything", "pick", "rest", "done"]);
  });

  it("inbox zero goes straight to the closing moment when empty", () => {
    expect(buildSteps("inbox", snap())).toEqual(["done"]);
    expect(buildSteps("inbox", snap({ inbox: 4 }))).toEqual(["sort", "done"]);
  });

  it("custom routines get one checklist step per item", () => {
    expect(buildSteps("6f1c0f9e-1d5b-4b7a-9c39-2b8f4f1e0a11", snap(), [{ id: "a" }, { id: "b" }])).toEqual([
      "check:a",
      "check:b",
      "done",
    ]);
  });
});

describe("resumeIndex", () => {
  const steps = buildSteps("morning", snap({ leftovers: 1, inbox: 1, today: 1 }));

  it("starts at the beginning without a saved run", () => {
    expect(resumeIndex(steps, null)).toBe(0);
  });

  it("prefers the saved step id over the index", () => {
    expect(resumeIndex(steps, { currentStep: 1, stepId: "focus" })).toBe(steps.indexOf("focus"));
  });

  it("falls back to the index when the saved step no longer exists", () => {
    const fewer = buildSteps("morning", snap({ today: 1 }));
    expect(resumeIndex(fewer, { currentStep: 2, stepId: "inbox" })).toBe(2);
  });

  it("never resumes into the closing step", () => {
    expect(resumeIndex(steps, { currentStep: 99 })).toBe(steps.length - 2);
  });
});

describe("stepTo / keys / landing", () => {
  it("clamps at both ends", () => {
    const steps = buildSteps("inbox", snap({ inbox: 1 }));
    expect(stepTo(steps, 0, -1)).toBe(0);
    expect(stepTo(steps, 1, 1)).toBe(1);
    expect(stepTo(steps, 0, 1)).toBe(1);
  });

  it("validates routine keys", () => {
    expect(isRoutineKey("morning")).toBe(true);
    expect(isRoutineKey("6f1c0f9e-1d5b-4b7a-9c39-2b8f4f1e0a11")).toBe(true);
    expect(isRoutineKey("nope")).toBe(false);
    expect(isRoutineKey("breathe")).toBe(true);
    // Logged mindful moments are not routines that can be run.
    expect(isRoutineKey("stand")).toBe(false);
  });

  it("breathes: pick a rhythm, then breathe", () => {
    expect(buildSteps("breathe", EMPTY_SNAPSHOT)).toEqual(["breathSetup", "breathing", "done"]);
  });

  it("lands on the relevant view", () => {
    expect(landingFor("weekly")).toBe("/week");
    expect(landingFor("inbox")).toBe("/inbox");
    expect(landingFor("morning")).toBe("/today");
    expect(landingFor("6f1c0f9e-1d5b-4b7a-9c39-2b8f4f1e0a11")).toBe("/routines");
    // A breath goes back to where it was started.
    expect(landingFor("breathe", "/inbox")).toBe("/inbox");
    expect(landingFor("breathe")).toBe("/routines");
  });
});
