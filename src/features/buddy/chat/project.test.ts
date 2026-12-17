import { describe, expect, it } from "vitest";
import type { TimelineModel } from "@/features/projects/lib/timeline";
import { CHAT_TOOLS, parseChanges, toChanges, type ChangeTask } from "./lib";
import {
  decisionLine,
  decisionsSlice,
  decisionsText,
  notesSlice,
  notesText,
  phaseLine,
  timelineText,
  type TimelineLines,
} from "./project";

const today = "2026-12-11";
const P = "aaaaaaaa-0000-4000-8000-000000000000";
const Q = "bbbbbbbb-0000-4000-8000-000000000000";
const BUILD = "11111111-0000-4000-8000-000000000000";
const TEST = "22222222-0000-4000-8000-000000000000";
const LAUNCH = "33333333-0000-4000-8000-000000000000";
const OTHER = "44444444-0000-4000-8000-000000000000";

const phase = (id: string, name: string, startDate: string, endDate: string, position = 0) => ({ id, name, startDate, endDate, color: "sage", position });
const model: TimelineLines = {
  phases: [phase(BUILD, "Build", "2027-01-05", "2027-02-14"), phase(TEST, "Test", "2027-02-15", "2027-03-01", 1), phase(LAUNCH, "Launch", "2027-03-02", "2027-03-10", 2)],
  milestones: [{ id: "m1", name: "Go live", date: "2027-03-10", phaseId: LAUNCH }],
  dependencies: [
    { phaseId: TEST, dependsOnId: BUILD },
    { phaseId: LAUNCH, dependsOnId: TEST },
  ],
  tasks: [
    { phaseId: BUILD, status: "done" },
    { phaseId: BUILD, status: "open" },
    { phaseId: BUILD, status: "cancelled" },
  ],
};

describe("timeline lines", () => {
  it("writes a phase on one line with progress and dependencies", () => {
    expect(phaseLine(model, TEST)).toBe("22222222 · Test · 2027-02-15–2027-03-01 · after 11111111");
    expect(phaseLine(model, BUILD)).toBe("11111111 · Build · 2027-01-05–2027-02-14 · 1/2 done");
  });

  it("lists phases by start and milestones, and says what was cut", () => {
    const text = timelineText(model);
    expect(text[0]).toContain("phases:\n- 11111111 · Build");
    expect(text[1]).toBe("milestones: Go live 2027-03-10");
    const many = { ...model, phases: Array.from({ length: 15 }, (_, i) => phase(`${i.toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`, `P${i}`, "2027-01-01", "2027-01-02", i)) };
    expect(timelineText(many)[0]).toContain("(3 more)");
  });

  it("writes nothing for a project without a timeline", () => {
    expect(timelineText({ phases: [], milestones: [], dependencies: [], tasks: [] })).toEqual([]);
  });
});

describe("decisions and notes", () => {
  const rows = Array.from({ length: 7 }, (_, i) => ({ title: `Decision ${i}`, status: "accepted" as const, decidedAt: `2026-12-0${i + 1}` }));

  it("formats one decision, marking status and undated ones", () => {
    expect(decisionLine(rows[0]!)).toBe("2026-12-01 · Decision 0");
    expect(decisionLine({ title: "Maybe\n  Postgres", status: "proposed", decidedAt: null })).toBe("open · Maybe Postgres · (proposed)");
    expect(decisionLine({ title: "x".repeat(200), status: "accepted", decidedAt: "2026-01-01" }).length).toBeLessThan(140);
  });

  it("shows the latest five with how many more", () => {
    const text = decisionsText(rows)!;
    expect(text.split("\n")).toHaveLength(1 + 5 + 1);
    expect(text).toContain("(2 more, read part decisions)");
    expect(decisionsText([])).toBeNull();
  });

  it("pages decisions for read", () => {
    expect(decisionsSlice([])).toBe("No decisions.");
    expect(decisionsSlice(rows, 0, 3)).toContain("(4 more; read again with offset 3)");
    expect(decisionsSlice(rows, 5, 3)).not.toContain("more");
    expect(decisionsSlice(rows, 9)).toBe("End of decisions.");
  });

  it("clips notes with the total length", () => {
    expect(notesText("  ")).toBeNull();
    expect(notesText("short")).toBe("notes: short");
    expect(notesText("a".repeat(700))).toMatch(/^notes: a{600}… \(700 chars, read part notes\)$/);
  });

  it("windows notes for read", () => {
    const notes = "a".repeat(9000);
    expect(notesSlice("")).toBe("No notes.");
    expect(notesSlice("hello")).toBe("hello");
    const first = notesSlice(notes);
    expect(first.startsWith("[chars 0–4000 of 9000; read again with offset 4000]")).toBe(true);
    expect(notesSlice(notes, 8000)).toBe(`[chars 8000–9000 of 9000]\n${"a".repeat(1000)}`);
    expect(notesSlice(notes, 9000)).toBe("End of notes.");
  });
});

describe("tool schema", () => {
  it("has read, and the new ops in propose", () => {
    const names = CHAT_TOOLS.map((t) => t.name);
    expect(names).toContain("read");
    const propose = JSON.stringify(CHAT_TOOLS.find((t) => t.name === "propose"));
    for (const op of ["add_phase", "move_phase", "add_milestone", "set_task_phase", "add_decision"]) expect(propose).toContain(op);
  });
});

const models = new Map<string, TimelineModel>([
  [P, model],
  [Q, { phases: [phase(OTHER, "Elsewhere", "2027-01-01", "2027-01-31")], milestones: [], dependencies: [] }],
]);
const task = (patch: Partial<ChangeTask> = {}): ChangeTask => ({
  id: "1a2b3c4d-0000-4000-8000-000000000000",
  title: "Write spec",
  status: "open",
  list: "active",
  scheduledDate: null,
  scheduledWeek: null,
  scheduledTime: null,
  focusDate: null,
  dueDate: null,
  priority: 0,
  estimateMin: null,
  projectId: P,
  phaseId: null,
  ...patch,
});
const ctx = {
  today,
  weekStartsOn: 1,
  projects: [
    { id: P, name: "Payments" },
    { id: Q, name: "Mobile" },
  ],
  people: [],
  timeline: {
    models,
    phaseProjects: new Map([
      ["11111111", P],
      ["44444444", Q],
    ]),
    meetings: new Map([
      ["cccccccc", { id: "cccccccc-0000-4000-8000-000000000000", title: "Kickoff", projectId: P }],
      ["dddddddd", { id: "dddddddd-0000-4000-8000-000000000000", title: "Lunch", projectId: null }],
    ]),
  },
};
const run = (raw: unknown[], t = task()) => {
  const parsed = parseChanges(raw);
  const out = toChanges(parsed.changes, new Map([["1a2b3c4d", t]]), ctx);
  return { changes: out.changes, problems: [...parsed.problems, ...out.problems] };
};

describe("add_phase", () => {
  it("maps a valid phase, choosing the next colour", () => {
    const { changes, problems } = run([{ op: "add_phase", project: "payments", title: "Beta", start: "2027-03-11", end: "2027-04-01" }]);
    expect(problems).toEqual([]);
    expect(changes[0]).toMatchObject({ kind: "phase_add", projectId: P, projectName: "Payments", name: "Beta", color: "sky" });
  });

  it("accepts the project by short id", () => {
    expect(run([{ op: "add_phase", project: "aaaaaaaa", title: "Beta", start: "2027-03-11", end: "2027-03-11" }]).changes).toHaveLength(1);
  });

  it("reports bad input back", () => {
    const bad = run([
      { op: "add_phase", project: "Nope", title: "X", start: "2027-01-01", end: "2027-01-02" },
      { op: "add_phase", project: "Payments", start: "2027-01-01", end: "2027-01-02" },
      { op: "add_phase", project: "Payments", title: "X", start: "2027-02-30", end: "2027-03-02" },
      { op: "add_phase", project: "Payments", title: "X", start: "2027-03-05", end: "2027-03-01" },
      { op: "add_phase", project: "Payments", title: "X", start: "1999-01-01", end: "2027-03-01" },
    ]);
    expect(bad.changes).toEqual([]);
    expect(bad.problems).toHaveLength(5);
    expect(bad.problems[0]).toContain("unknown project Nope");
  });
});

describe("move_phase", () => {
  it("counts the dependents that get pushed along", () => {
    const { changes } = run([{ op: "move_phase", id: "11111111", start: "2027-01-12", end: "2027-02-28" }]);
    expect(changes[0]).toMatchObject({ kind: "phase_move", phaseId: BUILD, name: "Build", startDate: "2027-01-12", endDate: "2027-02-28", pushed: 2 });
  });

  it("with only start it keeps the length", () => {
    const { changes } = run([{ op: "move_phase", id: "11111111", start: "2027-01-12" }]);
    expect(changes[0]).toMatchObject({ startDate: "2027-01-12", endDate: "2027-02-21" });
  });

  it("pushes nothing when moved earlier or when there is room", () => {
    const { changes } = run([{ op: "move_phase", id: "33333333", start: "2027-03-20", end: "2027-03-25" }]);
    expect(changes[0]).toMatchObject({ pushed: 0 });
  });

  it("rejects unknown ids, no dates, no-ops and reversed ranges", () => {
    const { changes, problems } = run([
      { op: "move_phase", id: "99999999", start: "2027-01-12" },
      { op: "move_phase", id: "11111111" },
      { op: "move_phase", id: "11111111", start: "2027-01-05", end: "2027-02-14" },
      { op: "move_phase", id: "11111111", start: "2027-05-01", end: "2027-04-01" },
      { op: "move_phase", id: "11111111", start: "soon" },
    ]);
    expect(changes).toEqual([]);
    expect(problems).toHaveLength(5);
  });

  it("sees an earlier move of the same phase in the same batch", () => {
    const { changes } = run([
      { op: "move_phase", id: "11111111", start: "2027-01-12" },
      { op: "move_phase", id: "11111111", start: "2027-01-12" },
    ]);
    expect(changes).toHaveLength(1);
  });
});

describe("add_milestone", () => {
  it("maps a milestone, optionally in a phase by id or name", () => {
    const { changes } = run([
      { op: "add_milestone", project: "Payments", title: "Beta out", date: "2027-02-01" },
      { op: "add_milestone", project: "Payments", title: "Freeze", date: "2027-02-10", phase: "build" },
      { op: "add_milestone", project: "Payments", title: "Ship", date: "2027-03-10", phase: "33333333" },
    ]);
    expect(changes.map((c) => c.kind === "milestone_add" && c.phaseId)).toEqual([null, BUILD, LAUNCH]);
  });

  it("rejects a phase of another project, a bad date and a missing name", () => {
    const { changes, problems } = run([
      { op: "add_milestone", project: "Payments", title: "X", date: "2027-02-01", phase: "Elsewhere" },
      { op: "add_milestone", project: "Payments", title: "X", date: "tomorrow" },
      { op: "add_milestone", project: "Payments", date: "2027-02-01" },
    ]);
    expect(changes).toEqual([]);
    expect(problems[0]).toContain("unknown phase Elsewhere in Payments");
    expect(problems).toHaveLength(3);
  });
});

describe("set_task_phase", () => {
  it("puts a task in a phase of its project and takes it out again", () => {
    expect(run([{ op: "set_task_phase", id: "1a2b3c4d", phase: "11111111" }]).changes[0]).toMatchObject({
      kind: "task_phase",
      phaseId: BUILD,
      phaseName: "Build",
      was: null,
    });
    expect(run([{ op: "set_task_phase", id: "1a2b3c4d", phase: "none" }], task({ phaseId: BUILD })).changes[0]).toMatchObject({
      phaseId: null,
      was: BUILD,
    });
  });

  it("rejects a phase of another project, no project, unknown phase or task, and no-ops", () => {
    expect(run([{ op: "set_task_phase", id: "1a2b3c4d", phase: "44444444" }]).problems[0]).toContain("belongs to another project");
    expect(run([{ op: "set_task_phase", id: "1a2b3c4d", phase: "11111111" }], task({ projectId: null })).problems[0]).toContain("no project");
    expect(run([{ op: "set_task_phase", id: "1a2b3c4d", phase: "Nope" }]).problems[0]).toContain("unknown phase");
    expect(run([{ op: "set_task_phase", id: "ffffffff", phase: "11111111" }]).problems[0]).toContain("unknown task id");
    expect(run([{ op: "set_task_phase", id: "1a2b3c4d", phase: "none" }]).problems[0]).toContain("no phase");
    expect(run([{ op: "set_task_phase", id: "1a2b3c4d", phase: "11111111" }], task({ phaseId: BUILD })).problems[0]).toContain("already");
  });
});

describe("add_decision", () => {
  it("records on a project, or on a meeting's project", () => {
    expect(run([{ op: "add_decision", project: "Payments", text: "Use  Postgres" }]).changes[0]).toMatchObject({
      kind: "decision_add",
      projectId: P,
      meetingId: null,
      text: "Use Postgres",
    });
    expect(run([{ op: "add_decision", id: "cccccccc", text: "Ship on Friday" }]).changes[0]).toMatchObject({
      projectId: P,
      meetingId: "cccccccc-0000-4000-8000-000000000000",
      meetingTitle: "Kickoff",
    });
  });

  it("rejects a meeting without a project, unknown targets and empty text", () => {
    const { changes, problems } = run([
      { op: "add_decision", id: "dddddddd", text: "x" },
      { op: "add_decision", id: "eeeeeeee", text: "x" },
      { op: "add_decision", project: "Payments" },
    ]);
    expect(changes).toEqual([]);
    expect(problems).toHaveLength(3);
  });

  it("clips long text", () => {
    const c = run([{ op: "add_decision", project: "Payments", text: "y".repeat(500) }]).changes[0];
    expect(c?.kind === "decision_add" && c.text.length).toBe(300);
  });
});

describe("without timeline context", () => {
  it("reports project ops instead of crashing", () => {
    const parsed = parseChanges([{ op: "add_phase", project: "Payments", title: "X", start: "2027-01-01", end: "2027-01-02" }]);
    const out = toChanges(parsed.changes, new Map(), { ...ctx, timeline: undefined });
    expect(out.changes).toEqual([]);
    expect(out.problems).toHaveLength(1);
  });
});
