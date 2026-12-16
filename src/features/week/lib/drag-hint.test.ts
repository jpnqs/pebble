import { describe, expect, it } from "vitest";
import { lightestDayAhead, loadAfterDrop, loadsWithout } from "./drag-hint";
import { weekDayInfo } from "./week";

const task = (id: string, scheduledDate: string | null, estimateMin: number | null) => ({ id, scheduledDate, estimateMin });

describe("loadsWithout / loadAfterDrop", () => {
  const tasks = [task("a", "2026-12-14", 60), task("b", "2026-12-14", 30), task("c", "2026-12-15", null), task("d", null, 90)];

  it("sums estimates per day, without the dragged task", () => {
    const loads = loadsWithout(tasks, { id: "b" });
    expect(loads.get("2026-12-14")).toBe(60);
    expect(loads.get("2026-12-15")).toBe(0);
    expect(loads.size).toBe(2);
  });

  it("adds the dragged task's estimate to the hovered day", () => {
    const dragged = tasks[1]!;
    const loads = loadsWithout(tasks, dragged);
    expect(loadAfterDrop(loads, "2026-12-14", dragged)).toBe(90);
    expect(loadAfterDrop(loads, "2026-12-16", dragged)).toBe(30);
    expect(loadAfterDrop(loads, "2026-12-16", task("x", null, null))).toBe(0);
  });
});

describe("lightestDayAhead", () => {
  // Week of Mon 14 Dec 2026, today Wednesday.
  const days = weekDayInfo("2026-12-14", "2026-12-16");

  it("points at the lightest day from today on, ignoring past days", () => {
    const loads = new Map([
      ["2026-12-14", 0],
      ["2026-12-16", 240],
      ["2026-12-17", 120],
      ["2026-12-18", 60],
      ["2026-12-19", 60],
      ["2026-12-20", 90],
    ]);
    expect(lightestDayAhead(days, loads)).toBe("2026-12-18");
  });

  it("counts days without tasks as empty", () => {
    expect(lightestDayAhead(days, new Map([["2026-12-16", 30]]))).toBe("2026-12-17");
  });

  it("has nothing to say when every day ahead is equally full", () => {
    expect(lightestDayAhead(days, new Map())).toBe(null);
  });

  it("has nothing to say on the last day of the week", () => {
    expect(lightestDayAhead(weekDayInfo("2026-12-14", "2026-12-20"), new Map([["2026-12-20", 30]]))).toBe(null);
  });
});
