import { describe, expect, it } from "vitest";
import {
  draftTask,
  nextSelection,
  placementOf,
  rankForIndex,
  rankForStep,
  resolveTasks,
  samePlace,
  selectionAfterChange,
  shortTime,
  splitFocus,
  splitMinutes,
  sumEstimates,
  type TaskOverride,
  type TaskView,
} from "./model";

const task = (id: string, rank: string, extra: Partial<TaskView> = {}) =>
  draftTask({ title: id, list: "inbox", scheduledDate: null, scheduledWeek: null, ...extra }, id, rank);

describe("placementOf", () => {
  it("maps each place back to a placement", () => {
    expect(placementOf({ list: "inbox", scheduledDate: null, scheduledWeek: null })).toEqual({ kind: "inbox" });
    expect(placementOf({ list: "someday", scheduledDate: null, scheduledWeek: null })).toEqual({ kind: "someday" });
    expect(placementOf({ list: "active", scheduledDate: "2026-12-10", scheduledWeek: null })).toEqual({
      kind: "date",
      date: "2026-12-10",
    });
    expect(placementOf({ list: "active", scheduledDate: null, scheduledWeek: "2026-12-07" })).toEqual({
      kind: "week",
      weekStart: "2026-12-07",
    });
    expect(placementOf({ list: "active", scheduledDate: null, scheduledWeek: null })).toEqual({ kind: "anytime" });
  });
});

describe("resolveTasks", () => {
  const a = task("a", "a0");
  const b = task("b", "a1");
  const c = task("c", "a2");

  it("returns the base list unchanged without optimistic state", () => {
    expect(resolveTasks({ base: [a, b, c] }).map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  it("drops removed, completed and moved tasks by default", () => {
    const overrides = new Map<string, TaskOverride>([
      ["a", { patch: {}, removed: true }],
      ["b", { patch: { status: "done" } }],
      ["c", { patch: { title: "renamed" } }],
    ]);
    expect(resolveTasks({ base: [a, b, c], overrides }).map((t) => t.title)).toEqual(["renamed"]);
    const moved = new Map<string, TaskOverride>([["c", { patch: { list: "someday" } }]]);
    expect(resolveTasks({ base: [a, b, c], overrides: moved }).map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("pulls matching tasks from the pool when a match rule is given", () => {
    const leftover = task("l", "a5", { list: "active", scheduledDate: "2026-12-01" });
    const overrides = new Map<string, TaskOverride>([["l", { patch: { scheduledDate: "2026-12-10" } }]]);
    const isToday = (t: TaskView) => t.scheduledDate === "2026-12-10";
    const today = task("t", "a3", { list: "active", scheduledDate: "2026-12-10" });
    expect(
      resolveTasks({ base: [today], pool: [today, leftover], overrides, match: isToday }).map((t) => t.id),
    ).toEqual(["t", "l"]);
  });

  it("adds created tasks to their list and hides them once the server has them", () => {
    const draft = task("temp-1", "~1");
    const created = [{ task: draft, listId: "inbox" }];
    expect(resolveTasks({ base: [a], created, listId: "inbox" }).map((t) => t.id)).toEqual(["a", "temp-1"]);
    expect(resolveTasks({ base: [a], created, listId: "other" }).map((t) => t.id)).toEqual(["a"]);
    const real = task("real", "a9");
    const confirmed = [{ task: draft, listId: "inbox", realId: "real" }];
    expect(resolveTasks({ base: [a, real], created: confirmed, listId: "inbox" }).map((t) => t.id)).toEqual([
      "a",
      "real",
    ]);
  });

  it("re-sorts by rank after an optimistic reorder", () => {
    const overrides = new Map<string, TaskOverride>([["c", { patch: { rank: "a0V" } }]]);
    expect(resolveTasks({ base: [a, b, c], overrides }).map((t) => t.id)).toEqual(["a", "c", "b"]);
    expect(resolveTasks({ base: [c, a], sort: "none" }).map((t) => t.id)).toEqual(["c", "a"]);
  });
});

describe("rankForStep", () => {
  const list = [task("a", "a0"), task("b", "a1"), task("c", "a2")];

  it("moves down between the next two neighbours", () => {
    const r = rankForStep(list, 0, 1)!;
    expect(r.beforeId).toBe("b");
    expect(r.afterId).toBe("c");
    expect(r.rank > "a1" && r.rank < "a2").toBe(true);
  });

  it("moves up to the start", () => {
    const r = rankForStep(list, 1, -1)!;
    expect(r.beforeId).toBeNull();
    expect(r.afterId).toBe("a");
    expect(r.rank < "a0").toBe(true);
  });

  it("returns null at the edges", () => {
    expect(rankForStep(list, 0, -1)).toBeNull();
    expect(rankForStep(list, 2, 1)).toBeNull();
  });
});

describe("rankForIndex", () => {
  const list = [task("a", "a0"), task("b", "a1"), task("c", "a2"), task("d", "a3")];

  it("moves to the top and to the bottom", () => {
    const top = rankForIndex(list, 2, 0)!;
    expect([top.beforeId, top.afterId]).toEqual([null, "a"]);
    expect(top.rank < "a0").toBe(true);
    const bottom = rankForIndex(list, 1, 3)!;
    expect([bottom.beforeId, bottom.afterId]).toEqual(["d", null]);
    expect(bottom.rank > "a3").toBe(true);
  });

  it("is no move for the same or an unknown place", () => {
    expect(rankForIndex(list, 1, 1)).toBeNull();
    expect(rankForIndex(list, 1, 4)).toBeNull();
    expect(rankForIndex(list, -1, 0)).toBeNull();
  });
});

describe("nextSelection", () => {
  it("keeps the selected task or falls back to its old slot", () => {
    expect(nextSelection(["a", "b"], "b", 1)).toBe("b");
    expect(nextSelection(["a", "c"], "b", 1)).toBe("c");
    expect(nextSelection(["a"], "b", 3)).toBe("a");
    expect(nextSelection([], "b", 0)).toBeNull();
    expect(nextSelection(["a"], null, 0)).toBeNull();
  });
});

describe("selectionAfterChange", () => {
  it("keeps a task that is still there", () => {
    expect(selectionAfterChange(["a", "b", "c"], ["c", "b"], "b")).toBe("b");
  });

  it("lands on the row that took the acted-on row's place", () => {
    expect(selectionAfterChange(["a", "b", "c"], ["a", "c"], "b")).toBe("c");
    // The selected row and its successor left at once (e.g. bulk move): next survivor
    expect(selectionAfterChange(["a", "b", "c", "d"], ["a", "d"], "b")).toBe("d");
  });

  it("falls back to the previous row at the end", () => {
    expect(selectionAfterChange(["a", "b", "c"], ["a", "b"], "c")).toBe("b");
  });

  it("ignores a stale index when rows above changed", () => {
    // Row "a" above was removed earlier, so a remembered index of 2 would skip "d".
    expect(selectionAfterChange(["b", "c", "d"], ["b", "d"], "c", 2)).toBe("d");
  });

  it("handles new rows and empty lists", () => {
    expect(selectionAfterChange(["a", "b"], ["x", "a"], "b")).toBe("a");
    expect(selectionAfterChange(["a"], [], "a")).toBeNull();
    expect(selectionAfterChange(["a"], ["a"], null)).toBeNull();
    expect(selectionAfterChange([], ["x", "y"], "b", 1)).toBe("y");
  });
});

describe("small helpers", () => {
  it("sums estimates and splits minutes", () => {
    expect(sumEstimates([{ estimateMin: 30 }, { estimateMin: null }, { estimateMin: 45 }])).toBe(75);
    expect(splitMinutes(75)).toEqual({ h: 1, m: 15 });
  });

  it("shortens times and compares places", () => {
    expect(shortTime("09:30:00")).toBe("09:30");
    expect(shortTime(null)).toBeNull();
    const t = task("a", "a0");
    expect(samePlace(t, { ...t })).toBe(true);
    expect(samePlace(t, { ...t, list: "someday" })).toBe(false);
  });

  it("splits focus tasks from the rest", () => {
    const f = task("f", "a0", { focusDate: "2026-12-10" });
    const r = task("r", "a1");
    const { focus, rest } = splitFocus([f, r], "2026-12-10");
    expect(focus.map((t) => t.id)).toEqual(["f"]);
    expect(rest.map((t) => t.id)).toEqual(["r"]);
  });
});
