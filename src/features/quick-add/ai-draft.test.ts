import { describe, expect, it } from "vitest";
import { eveningDrafts, toDrafts, type AiQuickAddOutput } from "./ai-draft";

type AiTask = AiQuickAddOutput["tasks"][number];

const ctx = {
  today: "2026-12-11", // Friday
  weekStartsOn: 1,
  projects: [{ id: "11111111-1111-4111-8111-111111111111", name: "Payments platform" }],
  people: [{ name: "Ben Okafor" }, { name: "Chiara Rossi" }],
};

const task = (patch: Partial<AiTask>): AiTask => ({
  title: "Do it",
  notes: null,
  when: "inbox",
  date: null,
  time: null,
  dueDate: null,
  estimateMinutes: null,
  priority: "none",
  project: null,
  people: [],
  ...patch,
});

const one = (patch: Partial<AiTask>) => toDrafts({ tasks: [task(patch)] }, ctx)[0]!;

describe("toDrafts", () => {
  it("maps dates onto placements", () => {
    expect(one({ when: "date", date: "2026-12-11" }).input.placement).toEqual({ kind: "today" });
    expect(one({ when: "date", date: "2026-12-12" }).input.placement).toEqual({ kind: "tomorrow" });
    expect(one({ when: "date", date: "2026-12-15" }).input.placement).toEqual({ kind: "date", date: "2026-12-15" });
    expect(one({ when: "week_of", date: "2026-12-09" }).input.placement).toEqual({ kind: "thisWeek" });
    expect(one({ when: "week_of", date: "2026-12-23" }).input.placement).toEqual({ kind: "week", weekStart: "2026-12-21" });
    expect(one({ when: "date", date: "not a date" }).input.placement).toEqual({ kind: "inbox" });
  });

  it("matches projects and people, and keeps waiting-on follow-ups", () => {
    const draft = one({
      project: "payments",
      people: [
        { name: "ben okafor", role: "waiting_on", followUpDate: "2026-12-14" },
        { name: "Ben Okafor", role: "related", followUpDate: null },
        { name: "New Person", role: "related", followUpDate: "2026-12-14" },
      ],
    });
    expect(draft.input.projectId).toBe(ctx.projects[0]!.id);
    expect(draft.newProject).toBe(false);
    expect(draft.input.people).toEqual([
      { name: "Ben Okafor", role: "waiting_on", followUpDate: "2026-12-14" },
      { name: "New Person", role: "related" },
    ]);
  });

  it("creates unknown projects by name", () => {
    const draft = one({ project: "Data mesh" });
    expect(draft.input.projectName).toBe("Data mesh");
    expect(draft.newProject).toBe(true);
  });

  it("drops invalid values and times on undated tasks", () => {
    const draft = one({ when: "this_week", time: "14:00", dueDate: "2026-13-40", estimateMinutes: -5, priority: "high" });
    expect(draft.input).toEqual({ title: "Do it", placement: { kind: "thisWeek" }, priority: 3 });
    expect(one({ when: "today", time: "9:00" }).input.scheduledTime).toBeUndefined();
    expect(one({ when: "today", time: "09:30" }).input.scheduledTime).toBe("09:30");
  });

  it("skips empty titles", () => {
    expect(toDrafts({ tasks: [task({ title: "  " }), task({})] }, ctx)).toHaveLength(1);
  });
});

describe("eveningDrafts", () => {
  it("moves undated drafts to tomorrow and keeps dated ones", () => {
    const d = (placement: { kind: "inbox" } | { kind: "date"; date: string }) => ({
      input: { title: "x", placement },
      newProject: false,
    });
    const out = eveningDrafts([d({ kind: "inbox" }), d({ kind: "date", date: "2026-12-20" })]);
    expect(out.map((x) => x.input.placement)).toEqual([{ kind: "tomorrow" }, { kind: "date", date: "2026-12-20" }]);
  });
});
