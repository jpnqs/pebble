import { describe, expect, it } from "vitest";
import { extractRefs, lines, liveText, takeEvents, parseChanges, taskLine, toChanges, trimHistory, type ChangeTask, type LineTask } from "./lib";

const today = "2026-12-11";
const ctx = { today, weekStartsOn: 1, projects: [{ id: "p-1", name: "Payments" }], people: [{ name: "Anna Weber" }] };

const line = (patch: Partial<LineTask>): LineTask => ({
  id: "1a2b3c4d-0000-4000-8000-000000000000",
  title: "Review PR",
  status: "open",
  list: "active",
  scheduledDate: today,
  scheduledWeek: null,
  scheduledTime: null,
  dueDate: null,
  focusDate: null,
  priority: 0,
  estimateMin: null,
  project: null,
  people: [],
  ...patch,
});

const task: ChangeTask = {
  id: "1a2b3c4d-0000-4000-8000-000000000000",
  title: "Review PR",
  status: "open",
  list: "active",
  scheduledDate: today,
  scheduledWeek: null,
  scheduledTime: "09:30:00",
  focusDate: today,
  dueDate: null,
  priority: 0,
  estimateMin: null,
  projectId: null,
};
const tasks = new Map([["1a2b3c4d", task]]);

describe("taskLine", () => {
  it("packs a task into one short line", () => {
    expect(
      taskLine(
        line({
          scheduledTime: "09:30:00",
          focusDate: today,
          project: { name: "Payments" },
          people: [
            { name: "Anna", role: "related" },
            { name: "Ben", role: "waiting_on" },
          ],
          dueDate: "2026-12-12",
          priority: 3,
          estimateMin: 45,
        }),
        today,
      ),
    ).toBe("1a2b3c4d · Review PR · today 09:30 ★ · #Payments · @Anna · waiting on Ben · due 2026-12-12 · !high · ~45m");
  });

  it("says when in plain words", () => {
    expect(taskLine(line({ scheduledDate: "2026-12-09" }), today)).toContain("overdue 2026-12-09");
    expect(taskLine(line({ scheduledDate: "2026-12-12" }), today)).toContain("tomorrow");
    expect(taskLine(line({ scheduledDate: null, scheduledWeek: "2026-12-14" }), today)).toContain("week of 2026-12-14");
    expect(taskLine(line({ list: "inbox", scheduledDate: null }), today)).toBe("1a2b3c4d · Review PR · inbox");
    expect(taskLine(line({ status: "done" }), today)).toContain("· done");
  });

  it("notes when a list was cut short", () => {
    expect(lines(["a", "b"], 5)).toBe("a\nb\n(2 of 5)");
    expect(lines([], 0, "No tasks.")).toBe("No tasks.");
  });
});

describe("trimHistory", () => {
  it("keeps the last turns, alternating, starting with the user", () => {
    const history = trimHistory(
      [
        { role: "assistant", text: "Hi!" },
        { role: "user", text: "What's today?" },
        { role: "assistant", text: "x".repeat(2000) },
        { role: "user", text: "failed one" },
      ],
      "  and tomorrow?  ",
    );
    expect(history.map((t) => t.role)).toEqual(["user", "assistant", "user"]);
    expect(history[1]!.text.length).toBeLessThan(800);
    expect(history.at(-1)!.text).toBe("and tomorrow?");
  });
});

describe("extractRefs", () => {
  it("finds [[id]] mentions once each", () => {
    expect(extractRefs("Do [[1a2b3c4d]] then [[deadbeef]] and [[1a2b3c4d]], not [[nope]]")).toEqual(["1a2b3c4d", "deadbeef"]);
  });
});

describe("toChanges", () => {
  it("maps creates through the quick-add rules", () => {
    const { changes, problems } = toChanges(
      parseChanges([{ op: "create", title: "Call Anna", when: "tomorrow", time: "10:00", project: "payments", people: ["anna weber"] }])
        .changes,
      tasks,
      ctx,
    );
    expect(problems).toEqual([]);
    expect(changes).toEqual([
      {
        kind: "create",
        projectName: "Payments",
        input: {
          title: "Call Anna",
          placement: { kind: "tomorrow" },
          scheduledTime: "10:00",
          projectId: "p-1",
          people: [{ name: "Anna Weber", role: "related" }],
        },
      },
    ]);
  });

  it("acts on known tasks and keeps what undo needs", () => {
    const { changes } = toChanges(
      parseChanges([
        { op: "complete", id: "1a2b3c4d" },
        { op: "move", id: "1a2b3c4d", when: "date", date: "2026-12-15" },
        { op: "edit", id: "1a2b3c4d", priority: "high", due: "2026-12-14", project: "Payments" },
        { op: "focus", id: "1a2b3c4d" },
      ]).changes,
      tasks,
      ctx,
    );
    expect(changes).toEqual([
      { kind: "status", taskId: task.id, title: "Review PR", status: "done" },
      { kind: "move", taskId: task.id, title: "Review PR", placement: { kind: "date", date: "2026-12-15" }, undo: { kind: "date", date: today }, undoTime: "09:30", undoFocus: true },
      {
        kind: "edit",
        taskId: task.id,
        title: "Review PR",
        patch: { dueDate: "2026-12-14", priority: 3, projectId: "p-1" },
        undo: { dueDate: null, priority: 0, projectId: null },
        projectName: "Payments",
      },
      { kind: "focus", taskId: task.id, title: "Review PR", on: true },
    ]);
  });

  it("reports what it can't use instead of guessing", () => {
    const { changes, problems } = toChanges(
      parseChanges([
        { op: "complete", id: "ffffffff" },
        { op: "create" },
        { op: "move", id: "1a2b3c4d" },
        { op: "move", id: "1a2b3c4d", when: "date", date: "soon" },
        { op: "edit", id: "1a2b3c4d", project: "Nope" },
        { op: "edit", id: "1a2b3c4d", title: "Review PR" },
      ]).changes,
      tasks,
      ctx,
    );
    expect(changes).toEqual([]);
    expect(problems).toHaveLength(6);
    expect(parseChanges([{ op: "explode" }]).problems).toEqual(["change 1: invalid"]);
  });
});

describe("streaming", () => {
  it("takes whole lines and keeps the rest for the next chunk", () => {
    const first = takeEvents('{"t":"text","d":"Hel"}\n{"t":"text","d":"lo"}\n{"t":"to');
    expect(first.events).toEqual([
      { t: "text", d: "Hel" },
      { t: "text", d: "lo" },
    ]);
    const second = takeEvents(`${first.rest}ol","name":"tasks"}\nnot json\n`);
    expect(second).toEqual({ events: [{ t: "tool", name: "tasks" }], rest: "" });
  });

  it("hides a half-written mention at the end", () => {
    expect(liveText("Start with [[1a2b")).toBe("Start with ");
    expect(liveText("Start with [[1a2b3c4d]")).toBe("Start with ");
    expect(liveText("Start with [[1a2b3c4d]] now")).toBe("Start with [[1a2b3c4d]] now");
  });
});
