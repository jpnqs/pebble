import { describe, expect, it } from "vitest";
import type { TaskView } from "@/server/tasks/queries";
import {
  applyLinkPatches,
  buildWaitingBoard,
  bumpFollowUp,
  countDue,
  daysWaiting,
  isFollowUpDue,
  waitingStartedAt,
  type PersonLink,
} from "./waiting";

const TODAY = "2026-12-10";

function task(id: string, people: PersonLink[], extra: Partial<TaskView> = {}): TaskView {
  return {
    id,
    userId: "u",
    title: id,
    carryCount: 0,
    notes: "",
    status: "open",
    list: "active",
    scheduledDate: null,
    scheduledWeek: null,
    scheduledTime: null,
    dueDate: null,
    focusDate: null,
    priority: 0,
    estimateMin: null,
    projectId: null,
    boardColumnId: null,
    phaseId: null,
    parentId: null,
    meetingId: null,
    recurrence: null,
    recurrenceSourceId: null,
    rank: id,
    completedAt: null,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    project: null,
    people,
    subtaskCount: 0,
    subtaskDoneCount: 0,
    ...extra,
  };
}

const wait = (id: string, name: string, followUpDate: string | null = null): PersonLink => ({
  id,
  name,
  role: "waiting_on",
  followUpDate,
});
const rel = (id: string, name: string): PersonLink => ({ id, name, role: "related", followUpDate: null });

describe("follow-up dates", () => {
  it("is due on and after its day, never without a date", () => {
    expect(isFollowUpDue({ followUpDate: "2026-12-10" }, TODAY)).toBe(true);
    expect(isFollowUpDue({ followUpDate: "2026-12-01" }, TODAY)).toBe(true);
    expect(isFollowUpDue({ followUpDate: "2026-12-11" }, TODAY)).toBe(false);
    expect(isFollowUpDue({ followUpDate: null }, TODAY)).toBe(false);
  });

  it("bumps from today (default 3 days) across month ends", () => {
    expect(bumpFollowUp(TODAY)).toBe("2026-12-13");
    expect(bumpFollowUp("2026-12-30", 7)).toBe("2027-01-06");
  });

  it("counts whole days waiting, never negative", () => {
    expect(daysWaiting("2026-12-01", TODAY)).toBe(9);
    expect(daysWaiting(TODAY, TODAY)).toBe(0);
    expect(daysWaiting("2026-12-12", TODAY)).toBe(0);
  });
});

describe("buildWaitingBoard", () => {
  const anna = "a";
  const bob = "b";

  it("puts due follow-ups first and groups the rest by person alphabetically", () => {
    const tasks = [
      task("t1", [wait(bob, "Bob", "2026-12-20")]),
      task("t2", [wait(anna, "anna", "2026-12-09")]),
      task("t3", [wait(anna, "anna", null), rel(bob, "Bob")]),
      task("t4", [wait(anna, "anna", "2026-12-12")]),
      task("t5", [wait(bob, "Bob", "2026-12-08")]),
    ];
    const board = buildWaitingBoard(tasks, TODAY);
    expect(board.due.map((t) => t.id)).toEqual(["t5", "t2"]);
    expect(board.duePeople).toEqual({ t2: [anna], t5: [bob] });
    expect(board.groups.map((g) => g.person.name)).toEqual(["anna", "Bob"]);
    // follow-up date order, undated last
    expect(board.groups[0]!.tasks.map((t) => t.id)).toEqual(["t4", "t3"]);
    expect(board.groups[1]!.tasks.map((t) => t.id)).toEqual(["t1"]);
  });

  it("shows a task waiting on two people in both groups, but a due link only in the due section", () => {
    const tasks = [task("t1", [wait(anna, "Anna", "2026-12-01"), wait(bob, "Bob", null)])];
    const board = buildWaitingBoard(tasks, TODAY);
    expect(board.due.map((t) => t.id)).toEqual(["t1"]);
    expect(board.duePeople.t1).toEqual([anna]);
    expect(board.groups.map((g) => g.person.id)).toEqual([bob]);
  });

  it("ignores done tasks and related-only links, and uses person meta when given", () => {
    const tasks = [
      task("t1", [wait(anna, "Anna")], { status: "done" }),
      task("t2", [rel(anna, "Anna")]),
      task("t3", [wait(bob, "Bob")]),
    ];
    const board = buildWaitingBoard(tasks, TODAY, { [bob]: { id: bob, name: "Bob", team: "Platform", isTeam: false } });
    expect(board.due).toEqual([]);
    expect(board.groups).toHaveLength(1);
    expect(board.groups[0]!.person.team).toBe("Platform");
    expect(countDue(tasks, TODAY)).toBe(0);
  });

  it("counts tasks with any due follow-up once", () => {
    const tasks = [task("t1", [wait(anna, "Anna", TODAY), wait(bob, "Bob", "2026-12-02")]), task("t2", [wait(bob, "Bob")])];
    expect(countDue(tasks, TODAY)).toBe(1);
  });
});

describe("applyLinkPatches", () => {
  it("changes follow-ups and removes links without touching other tasks", () => {
    const tasks = [task("t1", [wait("a", "Anna", TODAY), rel("b", "Bob")]), task("t2", [wait("a", "Anna")])];
    const out = applyLinkPatches(tasks, [
      { taskId: "t1", personId: "a", kind: "followUp", followUpDate: "2026-12-13" },
      { taskId: "t1", personId: "b", kind: "remove" },
    ]);
    expect(out[0]!.people).toEqual([wait("a", "Anna", "2026-12-13")]);
    expect(out[1]).toBe(tasks[1]);
    expect(applyLinkPatches(tasks, [])).toBe(tasks);
  });
});

describe("waitingStartedAt", () => {
  const at = (link: PersonLink, linkedAt: string): PersonLink => ({ ...link, linkedAt });

  it("uses the earliest waiting-on link, not the task's creation", () => {
    const t = task("a", [
      at(wait("p1", "Ana"), "2026-12-05T09:00:00Z"),
      at(wait("p2", "Ben"), "2026-12-03T09:00:00Z"),
      at(rel("p3", "Cy"), "2026-12-02T09:00:00Z"),
    ]);
    expect(waitingStartedAt(t).toISOString()).toBe("2026-12-03T09:00:00.000Z");
  });

  it("can ask for one person's link", () => {
    const t = task("a", [at(wait("p1", "Ana"), "2026-12-05T09:00:00Z"), at(wait("p2", "Ben"), "2026-12-03T09:00:00Z")]);
    expect(waitingStartedAt(t, "p1").toISOString()).toBe("2026-12-05T09:00:00.000Z");
  });

  it("falls back to the task's creation for links without a time", () => {
    expect(waitingStartedAt(task("a", [wait("p1", "Ana")])).toISOString()).toBe("2026-12-01T10:00:00.000Z");
  });
});
