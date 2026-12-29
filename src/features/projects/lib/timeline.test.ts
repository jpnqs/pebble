import { describe, expect, it } from "vitest";
import {
  addDays,
  applyChange,
  checkDependency,
  dayAt,
  daysForDrag,
  defaultPhaseRange,
  detailFor,
  diffDays,
  dropIndex,
  fillRange,
  fitRange,
  headerCells,
  invertChange,
  movePhaseRow,
  movePhaseTo,
  isISODate,
  makeScale,
  monthEnd,
  normalizeRange,
  nudgeKeys,
  nudgeRange,
  phaseProgress,
  planDependency,
  planPhaseChange,
  planRange,
  PX_PER_DAY,
  quarterStart,
  resizeRange,
  scaleFor,
  spanDays,
  stepId,
  stepZoom,
  taskSpan,
  weekStart,
  wouldCycle,
  xOf,
  type TimelineModel,
} from "./timeline";

const phase = (id: string, startDate: string, endDate: string, position = 0) => ({
  id,
  name: id,
  startDate,
  endDate,
  color: "sage",
  position,
});

// A (Jan 1-10) -> B (Jan 11-20) -> C (Jan 21-31), plus D (Feb 10-15) with no dependencies.
const model = (): TimelineModel => ({
  phases: [
    phase("a", "2026-01-01", "2026-01-10"),
    phase("b", "2026-01-11", "2026-01-20", 1),
    phase("c", "2026-01-21", "2026-01-31", 2),
    phase("d", "2026-02-10", "2026-02-15", 3),
  ],
  milestones: [
    { id: "m-a", name: "A done", date: "2026-01-10", phaseId: "a" },
    { id: "m-b", name: "B review", date: "2026-01-18", phaseId: "b" },
    { id: "m-free", name: "Launch", date: "2026-02-01", phaseId: null },
  ],
  dependencies: [
    { phaseId: "b", dependsOnId: "a" },
    { phaseId: "c", dependsOnId: "b" },
  ],
});

describe("days", () => {
  it("validates real calendar days", () => {
    expect(isISODate("2026-02-28")).toBe(true);
    expect(isISODate("2026-02-30")).toBe(false);
    expect(isISODate("2026-2-3")).toBe(false);
    expect(isISODate(null)).toBe(false);
  });
  it("adds days across months, years and leap days", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("counts inclusive spans and differences", () => {
    expect(diffDays("2026-01-01", "2026-01-11")).toBe(10);
    expect(spanDays("2026-01-05", "2026-01-05")).toBe(1);
  });
  it("is stable over daylight-saving changes", () => {
    expect(diffDays("2026-03-28", "2026-03-30")).toBe(2);
    expect(diffDays("2026-10-24", "2026-10-26")).toBe(2);
  });
  it("finds week and month edges", () => {
    expect(weekStart("2026-01-07", 1)).toBe("2026-01-05"); // Wednesday -> Monday
    expect(weekStart("2026-01-04", 1)).toBe("2025-12-29"); // Sunday -> previous Monday
    expect(weekStart("2026-01-04", 0)).toBe("2026-01-04");
    expect(monthEnd("2026-02-10")).toBe("2026-02-28");
    expect(monthEnd("2028-02-10")).toBe("2028-02-29");
    expect(monthEnd("2026-12-05")).toBe("2026-12-31");
  });
});

describe("resize and keyboard", () => {
  const r = { startDate: "2026-01-10", endDate: "2026-01-20" };
  it("resizes an edge", () => {
    expect(resizeRange(r, "end", "2026-01-25")).toEqual({ startDate: "2026-01-10", endDate: "2026-01-25" });
    expect(resizeRange(r, "start", "2026-01-05")).toEqual({ startDate: "2026-01-05", endDate: "2026-01-20" });
  });
  it("never lets the end pass the start (1 day minimum)", () => {
    expect(resizeRange(r, "end", "2026-01-02")).toEqual({ startDate: "2026-01-10", endDate: "2026-01-10" });
    expect(resizeRange(r, "start", "2026-02-02")).toEqual({ startDate: "2026-01-20", endDate: "2026-01-20" });
  });
  it("normalizes reversed or out-of-range input", () => {
    expect(normalizeRange({ startDate: "2026-01-10", endDate: "2026-01-01" })).toEqual({ startDate: "2026-01-10", endDate: "2026-01-10" });
    expect(normalizeRange({ startDate: "1990-01-01", endDate: "2200-01-01" })).toEqual({ startDate: "2000-01-01", endDate: "2100-12-31" });
  });
  it("maps keys to nudges", () => {
    expect(nudgeKeys({ shiftKey: false, altKey: false }, 1)).toEqual({ mode: "move", days: 1 });
    expect(nudgeKeys({ shiftKey: true, altKey: false }, -1)).toEqual({ mode: "move", days: -7 });
    expect(nudgeKeys({ shiftKey: false, altKey: true }, 1)).toEqual({ mode: "resize", days: 1 });
  });
  it("moves or resizes by a nudge", () => {
    expect(nudgeRange(r, "move", 7)).toEqual({ startDate: "2026-01-17", endDate: "2026-01-27" });
    expect(nudgeRange(r, "resize", -1)).toEqual({ startDate: "2026-01-10", endDate: "2026-01-19" });
    expect(nudgeRange({ startDate: "2026-01-10", endDate: "2026-01-10" }, "resize", -1)).toEqual({
      startDate: "2026-01-10",
      endDate: "2026-01-10",
    });
  });
});

describe("dependencies", () => {
  it("detects cycles and self references", () => {
    const m = model();
    expect(wouldCycle(m.dependencies, "a", "c")).toBe(true); // a after c, but c is after b after a
    expect(wouldCycle(m.dependencies, "a", "b")).toBe(true);
    expect(wouldCycle(m.dependencies, "a", "a")).toBe(true);
    expect(wouldCycle(m.dependencies, "c", "a")).toBe(false);
    expect(wouldCycle(m.dependencies, "d", "c")).toBe(false);
  });
  it("gives a reason for a rejected link", () => {
    const m = model();
    expect(checkDependency(m.dependencies, "a", "c")).toEqual({ ok: false, reason: "cycle" });
    expect(checkDependency(m.dependencies, "a", "a")).toEqual({ ok: false, reason: "self" });
    expect(checkDependency(m.dependencies, "b", "a")).toEqual({ ok: false, reason: "duplicate" });
    expect(checkDependency(m.dependencies, "d", "c")).toEqual({ ok: true });
  });
});

describe("planPhaseChange", () => {
  it("pushes dependents transitively by the minimum needed", () => {
    const m = model();
    const change = planPhaseChange(m, "a", { startDate: "2026-01-06", endDate: "2026-01-15" }); // 5 days later
    expect(change!.phases).toEqual([
      { id: "a", startDate: "2026-01-06", endDate: "2026-01-15" },
      { id: "b", startDate: "2026-01-16", endDate: "2026-01-25" },
      { id: "c", startDate: "2026-01-26", endDate: "2026-02-05" },
    ]);
  });
  it("moves milestones along with a moved or pushed phase", () => {
    const change = planPhaseChange(model(), "a", { startDate: "2026-01-06", endDate: "2026-01-15" })!;
    expect(change.milestones).toEqual([
      { id: "m-a", date: "2026-01-15" },
      { id: "m-b", date: "2026-01-23" },
    ]);
  });
  it("leaves milestones where they are when only resizing", () => {
    const change = planPhaseChange(model(), "d", { startDate: "2026-02-10", endDate: "2026-02-20" })!;
    expect(change.milestones).toEqual([]);
    expect(change.phases).toEqual([{ id: "d", startDate: "2026-02-10", endDate: "2026-02-20" }]);
  });
  it("only pushes as far as needed when there is slack", () => {
    const m = model();
    m.phases[1] = phase("b", "2026-01-15", "2026-01-24", 1); // 4 days of slack after A
    m.phases[2] = phase("c", "2026-02-01", "2026-02-05", 2);
    const change = planPhaseChange(m, "a", { startDate: "2026-01-03", endDate: "2026-01-12" })!; // A ends Jan 12
    expect(change.phases.map((p) => p.id)).toEqual(["a"]); // B starts Jan 15 > Jan 12: nothing to push
  });
  it("does not pull dependents earlier when moving earlier", () => {
    const change = planPhaseChange(model(), "a", { startDate: "2025-12-20", endDate: "2025-12-29" })!;
    expect(change.phases.map((p) => p.id)).toEqual(["a"]);
  });
  it("pushes when the end is stretched past the next start", () => {
    const change = planPhaseChange(model(), "a", { startDate: "2026-01-01", endDate: "2026-01-13" })!;
    expect(change.phases).toEqual([
      { id: "a", startDate: "2026-01-01", endDate: "2026-01-13" },
      { id: "b", startDate: "2026-01-14", endDate: "2026-01-23" },
      { id: "c", startDate: "2026-01-24", endDate: "2026-02-03" },
    ]);
  });
  it("waits for the latest of several predecessors", () => {
    const m = model();
    m.dependencies.push({ phaseId: "c", dependsOnId: "d" }); // c also after d (Feb 15)
    const change = planPhaseChange(m, "a", { startDate: "2026-01-02", endDate: "2026-01-11" })!;
    // b moves by one day; c would start Jan 22 which is before d ends: c is pushed behind d.
    const c = change.phases.find((p) => p.id === "c")!;
    expect(c.startDate).toBe("2026-02-16");
  });
  it("handles diamonds (two paths to the same phase) once", () => {
    const m = model();
    m.phases.push(phase("e", "2026-01-11", "2026-01-12", 4));
    m.dependencies.push({ phaseId: "e", dependsOnId: "a" }, { phaseId: "c", dependsOnId: "e" });
    const change = planPhaseChange(m, "a", { startDate: "2026-01-06", endDate: "2026-01-15" })!;
    expect(change.phases.find((p) => p.id === "e")!.startDate).toBe("2026-01-16");
    expect(change.phases.find((p) => p.id === "c")!.startDate).toBe("2026-01-26");
  });
  it("changes nothing for an unchanged range, and null for an unknown phase", () => {
    expect(planPhaseChange(model(), "a", { startDate: "2026-01-01", endDate: "2026-01-10" })).toEqual({ phases: [], milestones: [] });
    expect(planPhaseChange(model(), "zzz", { startDate: "2026-01-01", endDate: "2026-01-10" })).toBeNull();
  });
  it("keeps a one-day phase one day long", () => {
    const m: TimelineModel = { phases: [phase("x", "2026-03-01", "2026-03-01")], milestones: [], dependencies: [] };
    expect(planPhaseChange(m, "x", { startDate: "2026-03-05", endDate: "2026-03-02" })!.phases).toEqual([
      { id: "x", startDate: "2026-03-05", endDate: "2026-03-05" },
    ]);
  });
  it("applies and inverts, so one undo restores everything", () => {
    const m = model();
    const change = planPhaseChange(m, "a", { startDate: "2026-01-06", endDate: "2026-01-15" })!;
    const moved = applyChange(m, change);
    expect(moved.phases.find((p) => p.id === "c")!.startDate).toBe("2026-01-26");
    const back = applyChange(moved, invertChange(m, change));
    expect(back).toEqual(m);
  });
});

describe("planDependency", () => {
  it("pushes a phase that would start before its new predecessor ends", () => {
    const m = model();
    const change = planDependency(m, "d", "c");
    expect(change.phases).toEqual([]); // d starts Feb 10, after c ends Jan 31
    const early: TimelineModel = { ...m, phases: m.phases.map((p) => (p.id === "d" ? phase("d", "2026-01-25", "2026-01-30", 3) : p)) };
    expect(planDependency(early, "d", "c").phases).toEqual([{ id: "d", startDate: "2026-02-01", endDate: "2026-02-06" }]);
  });
});

describe("progress and tasks", () => {
  it("counts done over all, ignoring cancelled", () => {
    expect(phaseProgress([{ status: "done" }, { status: "open" }, { status: "done" }, { status: "cancelled" }])).toEqual({
      done: 2,
      total: 3,
      ratio: 2 / 3,
    });
    expect(phaseProgress([])).toEqual({ done: 0, total: 0, ratio: 0 });
  });
  it("draws a bar, a dot, or nothing", () => {
    expect(taskSpan({ scheduledDate: "2026-01-02", dueDate: "2026-01-05" })).toEqual({ start: "2026-01-02", end: "2026-01-05", dot: false });
    expect(taskSpan({ scheduledDate: null, dueDate: "2026-01-05" })).toEqual({ start: "2026-01-05", end: "2026-01-05", dot: true });
    expect(taskSpan({ scheduledDate: "2026-01-05", dueDate: null })!.dot).toBe(true);
    expect(taskSpan({ scheduledDate: "2026-01-05", dueDate: "2026-01-05" })!.dot).toBe(true);
    expect(taskSpan({ scheduledDate: null, dueDate: null })).toBeNull();
    expect(taskSpan({ scheduledDate: "2026-01-09", dueDate: "2026-01-05" })).toEqual({ start: "2026-01-05", end: "2026-01-09", dot: false });
  });
});

describe("scale", () => {
  const scale = makeScale({ start: "2026-01-05", end: "2026-02-01" }, "weeks");
  it("maps days to x and back", () => {
    expect(scale.days).toBe(28);
    expect(xOf(scale, "2026-01-05")).toBe(0);
    expect(xOf(scale, "2026-01-06")).toBe(scale.pxPerDay);
    expect(dayAt(scale, scale.pxPerDay * 3 + 2)).toBe("2026-01-08");
    expect(xOf(scale, "2026-01-01")).toBeLessThan(0);
  });
  it("rounds drags to whole days", () => {
    expect(daysForDrag(scale, scale.pxPerDay * 2.4)).toBe(2);
    expect(daysForDrag(scale, -scale.pxPerDay * 2.6)).toBe(-3);
  });
  it("uses a narrower scale for months", () => {
    expect(makeScale({ start: "2026-01-01", end: "2026-01-31" }, "months").pxPerDay).toBeLessThan(scale.pxPerDay);
  });
});

describe("fitRange", () => {
  it("covers every phase with padding, snapped to whole weeks", () => {
    const r = fitRange([{ startDate: "2026-02-10", endDate: "2026-03-20" }], "2026-02-12", "weeks", 1);
    expect(r.start <= "2026-02-03").toBe(true);
    expect(r.end >= "2026-03-27").toBe(true);
    expect(new Date(`${r.start}T00:00:00Z`).getUTCDay()).toBe(1);
    expect(new Date(`${r.end}T00:00:00Z`).getUTCDay()).toBe(0);
  });
  it("includes today when it is near the plan, but not when the plan is far away", () => {
    const near = fitRange([{ startDate: "2026-03-01", endDate: "2026-03-10" }], "2026-02-01", "weeks", 1);
    expect(near.start <= "2026-02-01").toBe(true);
    const far = fitRange([{ startDate: "2024-03-01", endDate: "2024-03-10" }], "2026-02-01", "weeks", 1);
    expect(far.end < "2026-01-01").toBe(true);
  });
  it("shows a sensible window without any phases", () => {
    const r = fitRange([], "2026-02-12", "weeks", 1);
    expect(r.start <= "2026-02-12" && r.end >= "2026-02-12").toBe(true);
    expect(spanDays(r.start, r.end)).toBeGreaterThanOrEqual(42);
  });
  it("fits a single one-day phase and keeps a minimum width", () => {
    const r = fitRange([{ startDate: "2026-05-05", endDate: "2026-05-05" }], "2026-05-05", "weeks", 1);
    expect(spanDays(r.start, r.end)).toBeGreaterThanOrEqual(42);
    const months = fitRange([{ startDate: "2026-05-05", endDate: "2026-05-05" }], "2026-05-05", "months", 1);
    expect(months.start.endsWith("-01")).toBe(true);
    expect(spanDays(months.start, months.end)).toBeGreaterThanOrEqual(180);
  });
});

describe("headerCells", () => {
  it("lists months over weeks, clipped to the range", () => {
    const h = headerCells({ start: "2026-01-26", end: "2026-02-15" }, "weeks", 1);
    expect(h.top).toEqual([
      { start: "2026-01-26", days: 6 },
      { start: "2026-02-01", days: 15 },
    ]);
    expect(h.bottom.map((c) => c.start)).toEqual(["2026-01-26", "2026-02-02", "2026-02-09"]);
    expect(h.bottom.reduce((n, c) => n + c.days, 0)).toBe(21);
  });
  it("lists years over months", () => {
    const h = headerCells({ start: "2026-11-01", end: "2027-02-28" }, "months", 1);
    expect(h.top.map((c) => [c.start, c.days])).toEqual([
      ["2026-11-01", 61],
      ["2027-01-01", 59],
    ]);
    expect(h.bottom).toHaveLength(4);
  });
});

describe("defaults and selection", () => {
  it("starts a new phase after the last one, or today", () => {
    expect(defaultPhaseRange([], "2026-02-01")).toEqual({ startDate: "2026-02-01", endDate: "2026-02-14" });
    expect(defaultPhaseRange([{ endDate: "2026-02-10" }], "2026-02-01").startDate).toBe("2026-02-11");
    expect(defaultPhaseRange([{ endDate: "2025-12-01" }], "2026-02-01").startDate).toBe("2026-02-01");
    expect(defaultPhaseRange([{ endDate: "2026-09-01" }], "2026-02-01").startDate).toBe("2026-02-01");
  });
  it("steps through ids and stops at the ends", () => {
    expect(stepId(["a", "b", "c"], null, 1)).toBe("a");
    expect(stepId(["a", "b", "c"], null, -1)).toBe("c");
    expect(stepId(["a", "b", "c"], "b", 1)).toBe("c");
    expect(stepId(["a", "b", "c"], "c", 1)).toBe("c");
    expect(stepId(["a", "b", "c"], "gone", 1)).toBe("a");
    expect(stepId([], "a", 1)).toBeNull();
  });
});

describe("movePhaseRow", () => {
  const phases = [
    { id: "a", position: 0, startDate: "2026-01-01" },
    { id: "b", position: 0, startDate: "2026-02-01" },
    { id: "c", position: 5, startDate: "2026-03-01" },
  ];

  it("swaps with the neighbour and renumbers every row", () => {
    expect(movePhaseRow(phases, "c", -1)).toEqual([
      { id: "a", position: 0 },
      { id: "c", position: 1 },
      { id: "b", position: 2 },
    ]);
    expect(movePhaseRow(phases, "a", 1)).toEqual([
      { id: "b", position: 0 },
      { id: "a", position: 1 },
      { id: "c", position: 2 },
    ]);
  });

  it("does nothing at the ends or for an unknown phase", () => {
    expect(movePhaseRow(phases, "a", -1)).toBeNull();
    expect(movePhaseRow(phases, "c", 1)).toBeNull();
    expect(movePhaseRow(phases, "x", 1)).toBeNull();
  });
});

describe("movePhaseTo", () => {
  const phases = ["a", "b", "c", "d"].map((id, position) => ({ id, position, startDate: "2026-01-01" }));
  const ids = (order: { id: string }[] | null) => order?.map((o) => o.id).join("");

  it("moves over any distance, in both directions", () => {
    expect(ids(movePhaseTo(phases, "a", 3))).toBe("bcda");
    expect(ids(movePhaseTo(phases, "d", 0))).toBe("dabc");
    expect(ids(movePhaseTo(phases, "b", 2))).toBe("acbd");
  });
  it("clamps past the ends and returns null when nothing moves", () => {
    expect(ids(movePhaseTo(phases, "a", 99))).toBe("bcda");
    expect(movePhaseTo(phases, "b", 1)).toBeNull();
    expect(movePhaseTo(phases, "a", -5)).toBeNull();
    expect(movePhaseTo(phases, "x", 1)).toBeNull();
  });
});

describe("dropIndex", () => {
  it("passes a neighbour at its middle", () => {
    expect(dropIndex([40, 40, 40], 0)).toBe(0);
    expect(dropIndex([40, 40, 40], 20)).toBe(0);
    expect(dropIndex([40, 40, 40], 21)).toBe(1);
    expect(dropIndex([40, 40, 40], 61)).toBe(2);
    expect(dropIndex([40, 40, 40], 500)).toBe(3);
  });
  it("handles tall (expanded) rows and none at all", () => {
    expect(dropIndex([200, 40], 90)).toBe(0);
    expect(dropIndex([200, 40], 110)).toBe(1);
    expect(dropIndex([], 10)).toBe(0);
  });
});

describe("zoom levels", () => {
  const plan = [{ startDate: "2026-02-10", endDate: "2028-03-20" }];
  it("snaps quarters and years", () => {
    expect(quarterStart("2026-08-31")).toBe("2026-07-01");
    const q = fitRange(plan, "2026-02-12", "quarters", 1);
    expect(q).toEqual({ start: "2026-01-01", end: "2028-06-30" });
    const y = fitRange(plan, "2026-02-12", "years", 1);
    expect(y).toEqual({ start: "2025-01-01", end: "2028-12-31" });
  });
  it("has headers for every level that cover the range", () => {
    const range = { start: "2026-11-15", end: "2027-05-10" };
    for (const d of ["days", "weeks", "months", "quarters", "years"] as const) {
      const h = headerCells(range, d, 1);
      for (const row of [h.top, h.bottom]) expect(row.reduce((n, c) => n + c.days, 0)).toBe(spanDays(range.start, range.end));
    }
    expect(headerCells(range, "years", 1).bottom.map((c) => c.start)).toEqual(["2026-11-15", "2027-01-01", "2027-04-01"]);
  });
  it("fits the whole plan into the width", () => {
    const s = scaleFor(plan, "2026-02-12", "fit", 1, 1000);
    expect(s.width).toBeLessThanOrEqual(1000.001);
    expect(s.width).toBeGreaterThan(990);
    expect(s.start <= "2026-02-10" && s.end >= "2028-03-20").toBe(true);
    const short = scaleFor([{ startDate: "2026-02-10", endDate: "2026-02-12" }], "2026-02-12", "fit", 1, 1500);
    expect(short.pxPerDay).toBe(PX_PER_DAY.days);
    expect(short.width).toBeLessThanOrEqual(1500);
    expect(short.width).toBeGreaterThan(1400);
  });
  it("fills a wide window at a coarse level", () => {
    expect(scaleFor(plan, "2026-02-12", "years", 1, 2000).width).toBeGreaterThanOrEqual(2000);
    expect(fillRange({ start: "2026-01-01", end: "2026-01-31" }, 10, 100)).toEqual({ start: "2026-01-01", end: "2026-01-31" });
  });
  it("picks a header that has room", () => {
    expect([30, 10, 3, 0.5].map(detailFor)).toEqual(["days", "weeks", "months", "years"]);
  });
  it("steps in and out, also from fit", () => {
    expect(stepZoom("weeks", 1, 28)).toBe("days");
    expect(stepZoom("days", 1, 44)).toBe("days");
    expect(stepZoom("years", -1, 0.6)).toBe("years");
    expect(stepZoom("fit", 1, 1.2)).toBe("quarters");
    expect(stepZoom("fit", -1, 1.2)).toBe("years");
  });
  it("gives the whole plan some air", () => {
    const r = planRange([{ startDate: "2026-01-10", endDate: "2026-04-19" }], "2026-01-01");
    expect(r).toEqual({ start: "2026-01-07", end: "2026-04-22" });
  });
});
