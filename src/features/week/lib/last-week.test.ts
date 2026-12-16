import { describe, expect, it } from "vitest";
import { movedProjects, restorePlan } from "./last-week";

describe("movedProjects", () => {
  const p = (id: string, name: string) => ({ project: { id, name } });

  it("lists projects by finished tasks, then name", () => {
    const finished = [p("b", "Beta"), p("a", "Alpha"), p("b", "Beta"), { project: null }, p("c", "Cleo"), p("a", "Alpha")];
    expect(movedProjects(finished)).toEqual(["Alpha", "Beta", "Cleo"]);
    expect(movedProjects(finished, 1)).toEqual(["Alpha"]);
  });

  it("is empty without projects", () => {
    expect(movedProjects([{ project: null }])).toEqual([]);
  });
});

describe("restorePlan", () => {
  it("groups tasks by their original place and keeps start times", () => {
    const plan = restorePlan([
      { id: "1", scheduledDate: "2026-12-08", scheduledWeek: null, scheduledTime: "09:30" },
      { id: "2", scheduledDate: "2026-12-08", scheduledWeek: null, scheduledTime: null },
      { id: "3", scheduledDate: null, scheduledWeek: "2026-12-07", scheduledTime: null },
      { id: "4", scheduledDate: "2026-12-10", scheduledWeek: null, scheduledTime: null },
      { id: "5", scheduledDate: null, scheduledWeek: null, scheduledTime: null },
    ]);
    expect(plan.moves).toEqual([
      { placement: { kind: "date", date: "2026-12-08" }, ids: ["1", "2"] },
      { placement: { kind: "week", weekStart: "2026-12-07" }, ids: ["3"] },
      { placement: { kind: "date", date: "2026-12-10" }, ids: ["4"] },
    ]);
    expect(plan.times).toEqual([{ id: "1", time: "09:30" }]);
  });
});
