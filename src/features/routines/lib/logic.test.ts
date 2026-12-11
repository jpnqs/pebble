import { describe, expect, it } from "vitest";
import { draftTask } from "@/features/tasks/lib/model";
import type { TaskView } from "@/server/tasks/queries";
import { capacityCheck } from "./capacity";
import { currentItem, isLeftover, isPlanCandidate, isWaiting, isWeekTray, laterPlace, snapshotOf } from "./pool";
import { rhythmDays, runState } from "./rhythm";

const today = "2026-12-10";

describe("capacityCheck", () => {
  const t = (id: string, priority: number, estimateMin: number | null, focusDate: string | null = null) => ({
    id,
    priority,
    estimateMin,
    focusDate,
  });

  it("does nothing when the plan fits", () => {
    const res = capacityCheck([t("a", 0, 60), t("b", 1, null)], 120, today);
    expect(res).toMatchObject({ over: false, suggestions: [], planned: 60, unestimated: 1 });
  });

  it("suggests the lowest priority tasks first until it fits", () => {
    const res = capacityCheck([t("high", 3, 120), t("low", 1, 60), t("none", 0, 30), t("mid", 2, 90)], 240, today);
    expect(res.over).toBe(true);
    expect(res.suggestions).toEqual(["none", "low"]);
    expect(res.plannedAfter).toBe(210);
  });

  it("never suggests focus tasks", () => {
    const res = capacityCheck([t("focus", 0, 300, today), t("other", 2, 60)], 120, today);
    expect(res.suggestions).toEqual(["other"]);
    expect(res.plannedAfter).toBe(300);
  });

  it("prefers bigger tasks within the same priority", () => {
    const res = capacityCheck([t("small", 0, 15), t("big", 0, 90)], 30, today);
    expect(res.suggestions).toEqual(["big"]);
  });
});

describe("rhythm", () => {
  it("builds 14 days oldest first, keeping the best state per day", () => {
    const days = rhythmDays(today, [
      { date: today, state: "partly" },
      { date: today, state: "done" },
      { date: "2026-12-09", state: "partly" },
      { date: "2026-11-01", state: "done" },
    ]);
    expect(days).toHaveLength(14);
    expect(days[0]!.date).toBe("2026-11-27");
    expect(days[13]).toEqual({ date: today, state: "done" });
    expect(days[12]).toEqual({ date: "2026-12-09", state: "partly" });
    expect(days.filter((d) => d.state !== "none")).toHaveLength(2);
  });

  it("treats a bare dismissal as no run", () => {
    expect(runState({ completedAt: null, currentStep: 0, data: { dismissed: true } })).toBe("none");
    expect(runState({ completedAt: null, currentStep: 2, data: {} })).toBe("partly");
    expect(runState({ completedAt: new Date(), currentStep: 0, data: {} })).toBe("done");
  });
});

describe("pool filters", () => {
  const task = (id: string, extra: Partial<TaskView>) =>
    draftTask({ title: id, list: "active", scheduledDate: null, scheduledWeek: null, ...extra }, id, id);
  const weekStart = "2026-12-07";
  const tasks = [
    task("left", { scheduledDate: "2026-12-08" }),
    task("today", { scheduledDate: today }),
    task("inbox", { list: "inbox" }),
    task("someday", { list: "someday" }),
    task("tray", { scheduledWeek: "2026-12-14" }),
    task("thisWeekTray", { scheduledWeek: weekStart }),
    task("anytime", {}),
    task("done", { scheduledDate: "2026-12-01", status: "done" }),
    task("waiting", {
      scheduledDate: "2026-12-20",
      people: [{ id: "p", name: "Anna", role: "waiting_on", followUpDate: today }],
    }),
  ];

  it("counts a snapshot", () => {
    expect(snapshotOf(tasks, { today, weekStart }, { activeProjects: 2 })).toEqual({
      leftovers: 1,
      inbox: 1,
      today: 1,
      activeProjects: 2,
      waiting: 1,
      someday: 1,
      plan: 2,
      weekTray: 1,
    });
  });

  it("filters leftovers, plan candidates and due follow-ups", () => {
    expect(tasks.filter(isLeftover(today)).map((x) => x.id)).toEqual(["left"]);
    expect(tasks.filter(isPlanCandidate(weekStart)).map((x) => x.id)).toEqual(["tray", "anytime"]);
    expect(tasks.filter(isWaiting("2026-12-09")).map((x) => x.id)).toEqual([]);
    expect(tasks.filter(isWaiting(today)).map((x) => x.id)).toEqual(["waiting"]);
  });

  it("picks the first item that was not left for later", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(currentItem(items, [])).toEqual({ current: { id: "a" }, remaining: 3 });
    expect(currentItem(items, ["a"])).toEqual({ current: { id: "b" }, remaining: 2 });
    expect(currentItem(items, ["a", "b", "c"])).toEqual({ current: null, remaining: 0 });
  });
});

describe("morning swipe", () => {
  it("offers only this week's tray, not other weeks or dated tasks", () => {
    const tray = isWeekTray("2026-12-07");
    const base = { status: "open" as const, list: "active" as const, scheduledDate: null };
    expect(tray({ ...base, scheduledWeek: "2026-12-07" })).toBe(true);
    expect(tray({ ...base, scheduledWeek: "2026-12-14" })).toBe(false);
    expect(tray({ ...base, scheduledWeek: "2026-12-07", scheduledDate: "2026-12-09" })).toBe(false);
    expect(tray({ ...base, scheduledWeek: "2026-12-07", status: "done" })).toBe(false);
  });

  it("puts 'later' in this week, or next week on the week's last day", () => {
    expect(laterPlace({ today: "2026-12-10", weekStart: "2026-12-07" })).toEqual({ kind: "thisWeek" });
    expect(laterPlace({ today: "2026-12-13", weekStart: "2026-12-07" })).toEqual({ kind: "nextWeek" });
  });
});
