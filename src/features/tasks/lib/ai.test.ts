import { describe, expect, it } from "vitest";
import { stepsPrompt, toSteps, toTriage, triagePrompt, type TriageItem } from "./ai";

const ctx = {
  today: "2026-12-11",
  weekStartsOn: 1,
  projects: [{ id: "11111111-1111-4111-8111-111111111111", name: "Payments platform" }],
  people: [{ name: "Anna Weber" }, { name: "Platform team" }],
};
const items: TriageItem[] = [
  { id: "a", title: "Look into Postgres 17 logical replication", people: [] },
  { id: "b", title: "Ask platform team about k8s upgrade window", people: ["Platform team"] },
  { id: "c", title: "Random thought", people: [] },
];
const blank = { date: null, dueDate: null, estimateMinutes: null, priority: "none" as const, project: null, people: [] };

describe("toTriage", () => {
  it("maps answers by number onto tasks, projects and people", () => {
    const out = toTriage(
      {
        items: [
          { ...blank, n: 1, when: "someday", project: "payments platform", estimateMinutes: 60 },
          { ...blank, n: 2, when: "tomorrow", people: [{ name: "platform team", role: "related", followUpDate: null }, { name: "anna weber", role: "waiting_on", followUpDate: "2026-12-15" }] },
        ],
      },
      items,
      ctx,
    );
    expect(out).toEqual([
      {
        id: "a",
        title: items[0]!.title,
        placement: { kind: "someday" },
        projectId: ctx.projects[0]!.id,
        projectName: "Payments platform",
        estimateMin: 60,
        people: [],
      },
      {
        id: "b",
        title: items[1]!.title,
        placement: { kind: "tomorrow" },
        // Already linked people aren't suggested again; names use the user's spelling.
        people: [{ name: "Anna Weber", role: "waiting_on", followUpDate: "2026-12-15" }],
      },
    ]);
  });

  it("drops unknown projects, bad numbers, duplicates and no-op answers", () => {
    const out = toTriage(
      {
        items: [
          { ...blank, n: 3, when: "inbox" },
          { ...blank, n: 9, when: "today" },
          { ...blank, n: 1, when: "inbox", project: "New thing" },
          { ...blank, n: 1, when: "today" },
        ],
      },
      items,
      ctx,
    );
    expect(out).toEqual([]);
  });
});

describe("triagePrompt", () => {
  it("numbers items and lists existing people", () => {
    const prompt = triagePrompt(items, { ...ctx, weekday: "Friday", projects: ["Payments platform"], people: [] });
    expect(prompt).toContain("2. Ask platform team about k8s upgrade window (with: Platform team)");
    expect(prompt).toContain("Weeks start on Monday");
  });
});

describe("steps", () => {
  it("cleans, dedupes and caps suggested steps", () => {
    const steps = toSteps(
      { steps: ["1. Draft outline", "- Draft outline", "Book room", "Share draft", "a", "b", "c", "d", "e"] },
      ["book room"],
    );
    expect(steps).toEqual(["Draft outline", "Share draft", "a", "b", "c", "d", "e"]);
  });

  it("only includes notes and existing steps when present", () => {
    expect(stepsPrompt({ title: "Write ADR", notes: " ", project: null, existing: [] })).toBe("Task: Write ADR");
  });
});
