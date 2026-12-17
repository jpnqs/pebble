import { describe, expect, it } from "vitest";
import {
  cleanColumnName,
  columnFor,
  defaultColumns,
  deleteVerdict,
  groupByColumn,
  isValidBoard,
  neighbour,
  reorderColumns,
  restorableColumn,
  setDoneColumn,
  statusAfterMove,
  stepColumn,
  type BoardColumn,
} from "./board";

const cols: BoardColumn[] = [
  { id: "a", name: "To do", position: 0, isDone: false },
  { id: "b", name: "Doing", position: 1, isDone: false },
  { id: "c", name: "Done", position: 2, isDone: true },
];

describe("defaults", () => {
  it("makes To do, Doing and a done column", () => {
    const d = defaultColumns({ todo: "To do", doing: "Doing", done: "Done" });
    expect(d.map((c) => c.name)).toEqual(["To do", "Doing", "Done"]);
    expect(d.filter((c) => c.isDone)).toHaveLength(1);
    expect(d.map((c) => c.position)).toEqual([0, 1, 2]);
  });
  it("cleans names", () => {
    expect(cleanColumnName("  In   review ")).toBe("In review");
    expect(cleanColumnName("   ")).toBeNull();
    expect(cleanColumnName("x".repeat(100))).toHaveLength(40);
  });
});

describe("columnFor", () => {
  it("keeps an open task in its own open column", () => {
    expect(columnFor({ status: "open", boardColumnId: "b" }, cols)).toBe("b");
  });
  it("falls back to the first open column", () => {
    expect(columnFor({ status: "open", boardColumnId: null }, cols)).toBe("a");
    expect(columnFor({ status: "open", boardColumnId: "other-project" }, cols)).toBe("a");
    expect(columnFor({ status: "open", boardColumnId: "c" }, cols)).toBe("a");
  });
  it("puts finished tasks in the done column and hides cancelled ones", () => {
    expect(columnFor({ status: "done", boardColumnId: "a" }, cols)).toBe("c");
    expect(columnFor({ status: "cancelled", boardColumnId: "a" }, cols)).toBeNull();
  });
  it("groups in input order, with empty columns", () => {
    const g = groupByColumn(
      [
        { id: 1, status: "open", boardColumnId: "b" },
        { id: 2, status: "open", boardColumnId: null },
        { id: 3, status: "open", boardColumnId: "b" },
        { id: 4, status: "done", boardColumnId: null },
      ] as const,
      cols,
    );
    expect(g.get("a")!.map((t) => t.id)).toEqual([2]);
    expect(g.get("b")!.map((t) => t.id)).toEqual([1, 3]);
    expect(g.get("c")!.map((t) => t.id)).toEqual([4]);
  });
});

describe("reordering", () => {
  it("moves a column and renumbers", () => {
    const r = reorderColumns(cols, "c", 0);
    expect(r.map((c) => c.id)).toEqual(["c", "a", "b"]);
    expect(r.map((c) => c.position)).toEqual([0, 1, 2]);
  });
  it("steps and stops at the edges", () => {
    expect(stepColumn(cols, "a", 1).map((c) => c.id)).toEqual(["b", "a", "c"]);
    expect(stepColumn(cols, "a", -1).map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(reorderColumns(cols, "zzz", 1).map((c) => c.id)).toEqual(["a", "b", "c"]);
  });
  it("finds neighbours", () => {
    expect(neighbour(cols, "b", 1)?.id).toBe("c");
    expect(neighbour(cols, "a", -1)).toBeNull();
  });
});

describe("done column", () => {
  it("keeps exactly one done column", () => {
    const next = setDoneColumn(cols, "b");
    expect(next.filter((c) => c.isDone).map((c) => c.id)).toEqual(["b"]);
    expect(isValidBoard(next)).toBe(true);
  });
  it("validates", () => {
    expect(isValidBoard(cols)).toBe(true);
    expect(isValidBoard(cols.map((c) => ({ ...c, isDone: true })))).toBe(false);
    expect(isValidBoard(cols.map((c) => ({ ...c, isDone: false })))).toBe(false);
  });
});

describe("deleteVerdict", () => {
  it("moves tasks to the first remaining open column", () => {
    expect(deleteVerdict(cols, "a")).toEqual({ ok: true, fallbackId: "b" });
    expect(deleteVerdict(cols, "b")).toEqual({ ok: true, fallbackId: "a" });
  });
  it("refuses the done column and the last open column", () => {
    expect(deleteVerdict(cols, "c")).toEqual({ ok: false, reason: "done" });
    expect(deleteVerdict([cols[0]!, cols[2]!], "a")).toEqual({ ok: false, reason: "last" });
    expect(deleteVerdict(cols, "zzz")).toEqual({ ok: false, reason: "unknown" });
  });
});

describe("statusAfterMove", () => {
  it("completes in the done column and reopens out of it", () => {
    expect(statusAfterMove({ status: "open" }, cols[2]!)).toBe("done");
    expect(statusAfterMove({ status: "done" }, cols[2]!)).toBeNull();
    expect(statusAfterMove({ status: "done" }, cols[0]!)).toBe("open");
    expect(statusAfterMove({ status: "open" }, cols[1]!)).toBeNull();
    expect(statusAfterMove({ status: "done" }, null)).toBeNull();
  });
});

describe("edge cases", () => {
  it("restorableColumn only remembers this board's columns", () => {
    expect(restorableColumn({ boardColumnId: "b" }, cols)).toBe("b");
    expect(restorableColumn({ boardColumnId: "c" }, cols)).toBe("c");
    expect(restorableColumn({ boardColumnId: "other-project" }, cols)).toBeNull();
    expect(restorableColumn({ boardColumnId: null }, cols)).toBeNull();
  });

  it("a task of a deleted or foreign column shows in the first open column and can still be grouped", () => {
    const groups = groupByColumn(
      [
        { id: "1", status: "open" as const, boardColumnId: "gone" },
        { id: "2", status: "open" as const, boardColumnId: null },
      ],
      cols,
    );
    expect(groups.get("a")?.map((t) => t.id)).toEqual(["1", "2"]);
  });

  it("changing the done column never changes statuses, it only re-sorts the display", () => {
    const tasks = [
      { id: "open-in-b", status: "open" as const, boardColumnId: "b" },
      { id: "done-old", status: "done" as const, boardColumnId: "c" },
      { id: "open-in-old-done", status: "open" as const, boardColumnId: "c" },
    ];
    const next = setDoneColumn(cols, "b");
    const groups = groupByColumn(tasks, next);
    // Finished tasks follow the new done column, open ones never sit in a done column.
    expect(groups.get("b")?.map((t) => t.id)).toEqual(["done-old"]);
    expect(groups.get("a")?.map((t) => t.id)).toEqual(["open-in-b"]);
    expect(groups.get("c")?.map((t) => t.id)).toEqual(["open-in-old-done"]);
    expect(isValidBoard(next)).toBe(true);
  });

  it("a card dropped on the column it already shows in is not a move", () => {
    const task = { status: "open" as const, boardColumnId: null };
    expect(columnFor(task, cols)).toBe("a");
    expect(neighbour(cols, "a", -1)).toBeNull();
    expect(neighbour(cols, "c", 1)).toBeNull();
  });
});
