import { describe, expect, it } from "vitest";
import {
  buildDone,
  buildFocus,
  buildMood,
  buildProjectList,
  buildSlipping,
  buildTasks,
  buildWaiting,
  buildWeekLoad,
  projectBreakdown,
  summarize,
} from "./build";
import { widgetSpec, type TaskRow, type Widget } from "./types";

const today = "2026-12-17"; // Thursday
const weekStart = "2026-12-14";

const row = (n: number): TaskRow => ({
  id: `abcdef${String(n).padStart(2, "0")}-0000`,
  title: `Task ${n}`,
  status: "open",
  list: "active",
  scheduledDate: null,
  scheduledTime: null,
  dueDate: null,
  focused: false,
  priority: 0,
  estimateMin: null,
  project: null,
});

describe("widgetSpec", () => {
  it("applies defaults and drops odd values", () => {
    expect(widgetSpec.parse({ kind: "tasks", view: "nope", project: 5 })).toEqual({ kind: "tasks", view: "today" });
    expect(widgetSpec.parse({ kind: "week_load" })).toEqual({ kind: "week_load", week: "this" });
    expect(widgetSpec.parse({ kind: "done", days: 12 })).toEqual({ kind: "done", days: 7 });
    expect(widgetSpec.parse({ kind: "mood", days: 30 })).toEqual({ kind: "mood", days: 30 });
  });
  it("fails on an unknown kind", () => {
    expect(widgetSpec.safeParse({ kind: "nope" }).success).toBe(false);
    expect(widgetSpec.safeParse(null).success).toBe(false);
  });
});

describe("builders", () => {
  it("caps task rows but keeps the total", () => {
    const d = buildTasks(Array.from({ length: 20 }, (_, i) => row(i)), 20);
    expect(d.rows).toHaveLength(15);
    expect(d.total).toBe(20);
  });

  it("week load fills seven days and sums minutes", () => {
    const d = buildWeekLoad(
      weekStart,
      [
        { scheduledDate: "2026-12-17", estimateMin: 30 },
        { scheduledDate: "2026-12-17", estimateMin: null },
        { scheduledDate: "2026-12-14", estimateMin: 60 },
        { scheduledDate: "2026-12-30", estimateMin: 10 },
      ],
      { overdue: 2, unscheduled: 1 },
    );
    expect(d.days.map((x) => x.date)[0]).toBe("2026-12-14");
    expect(d.days).toHaveLength(7);
    expect(d.days[3]).toEqual({ date: "2026-12-17", count: 2, minutes: 30 });
    expect(d.days[6].count).toBe(0);
    expect(d.overdue).toBe(2);
  });

  it("done fills missing days and compares with the period before", () => {
    const d = buildDone(today, 7, [
      { date: "2026-12-17", count: 3 },
      { date: "2026-12-11", count: 2 }, // first day of the current 7
      { date: "2026-12-10", count: 4 }, // previous period
      { date: "2026-12-01", count: 9 }, // too old
    ]);
    expect(d.days).toHaveLength(7);
    expect(d.days[0]).toEqual({ date: "2026-12-11", count: 2 });
    expect(d.days[6]).toEqual({ date: "2026-12-17", count: 3 });
    expect(d.total).toBe(5);
    expect(d.previousTotal).toBe(4);
  });

  it("focus totals minutes and sessions", () => {
    const d = buildFocus(today, 7, [
      { date: "2026-12-17", minutes: 50, sessions: 2 },
      { date: "2026-12-10", minutes: 25, sessions: 1 }, // previous
    ]);
    expect(d.total).toBe(50);
    expect(d.previousTotal).toBe(25);
    expect(d.sessions).toBe(2);
  });

  it("splits a project by when its tasks are planned", () => {
    const t = (status: "open" | "done", scheduledDate: string | null) => ({ status, scheduledDate, scheduledWeek: null });
    const one = projectBreakdown(
      { id: "p", name: "Alpha" },
      [t("done", null), t("open", "2026-12-10"), t("open", today), t("open", "2026-12-19"), t("open", "2027-01-05"), t("open", null)],
      { today, weekStart },
    );
    expect(one).toMatchObject({ done: 1, open: 5, overdue: 1, today: 1, thisWeek: 1, later: 1, unscheduled: 1 });
  });

  it("lists projects with most open first, max 8", () => {
    const d = buildProjectList(Array.from({ length: 10 }, (_, i) => ({ id: `${i}`, name: `P${i}`, done: 0, open: i })));
    expect(d.list).toHaveLength(8);
    expect(d.list[0].open).toBe(9);
  });

  it("waiting is oldest first and capped", () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ taskId: `${i}`, title: "t", person: "Sam", since: `2026-12-${String(i + 1).padStart(2, "0")}` }));
    const d = buildWaiting([...rows].reverse());
    expect(d.rows).toHaveLength(10);
    expect(d.rows[0].since).toBe("2026-12-01");
  });

  it("slipping keeps carryCount >= 2, highest first", () => {
    const d = buildSlipping([
      { taskId: "a", title: "a", carryCount: 1 },
      { taskId: "b", title: "b", carryCount: 3 },
      { taskId: "c", title: "c", carryCount: 2 },
    ]);
    expect(d.rows.map((r) => r.taskId)).toEqual(["b", "c"]);
  });

  it("mood has null gaps, average and top tags", () => {
    const d = buildMood(today, 7, [
      { date: "2026-12-17", mood: 4, tags: ["sleep", "work"] },
      { date: "2026-12-16", mood: 2, tags: ["work"] },
      { date: "2026-12-01", mood: 5, tags: ["old"] },
    ]);
    expect(d.days).toHaveLength(7);
    expect(d.days[0].mood).toBeNull();
    expect(d.average).toBe(3);
    expect(d.tags[0]).toEqual({ tag: "work", count: 2 });
    expect(d.tags.some((t) => t.tag === "old")).toBe(false);
    expect(buildMood(today, 7, []).average).toBeNull();
  });
});

describe("summarize", () => {
  const base = { asOf: "2026-12-17T10:00:00Z", today } as const;

  it("describes the week load", () => {
    const data = buildWeekLoad(
      weekStart,
      [
        ...Array.from({ length: 5 }, () => ({ scheduledDate: "2026-12-17", estimateMin: 60 })),
        ...Array.from({ length: 9 }, () => ({ scheduledDate: "2026-12-15", estimateMin: null })),
      ],
      { overdue: 2, unscheduled: 0 },
    );
    const w: Widget = { ...base, spec: { kind: "week_load", week: "this" }, data };
    expect(summarize(w, { shareMood: false })).toBe("shown week_load: 14 open, ~5h, busiest Tue 2026-12-15 (9), 2 overdue");
  });

  it("lists short ids for tasks", () => {
    const w: Widget = { ...base, spec: { kind: "tasks", view: "today" }, data: buildTasks([row(1), row(2)]) };
    expect(summarize(w, { shareMood: false })).toContain("abcdef01 Task 1");
  });

  it("never leaks mood values unless shared", () => {
    const data = buildMood(today, 7, [{ date: today, mood: 5, tags: ["sleep"] }]);
    const w: Widget = { ...base, spec: { kind: "mood", days: 7 }, data };
    const hidden = summarize(w, { shareMood: false });
    expect(hidden).toBe("shown mood chart (values not shared)");
    expect(summarize(w, { shareMood: true })).toContain("average 5");
  });
});
