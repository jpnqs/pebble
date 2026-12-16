import { describe, expect, it } from "vitest";
import { BATCH_NUDGE_MAX, batchCandidates, batchNudgePrompt } from "./batch-nudge";

const anna = { id: "a", name: "Anna" };
const bob = { id: "b", name: "Bob" };
const task = (id: string, people: { id: string; name: string }[]) => ({ id, people });

describe("batchCandidates", () => {
  it("lists people with two or more due items, most first", () => {
    const due = [task("1", [anna, bob]), task("2", [anna]), task("3", [bob]), task("4", [anna, bob]), task("5", [bob])];
    const duePeople = { "1": ["a", "b"], "2": ["a"], "3": ["b"], "4": ["b"], "5": ["b"] };
    const list = batchCandidates(due, duePeople);
    expect(list.map((c) => [c.person.name, c.tasks.map((t) => t.id)])).toEqual([
      ["Bob", ["1", "3", "4", "5"]],
      ["Anna", ["1", "2"]],
    ]);
  });

  it("leaves out people with a single due item", () => {
    expect(batchCandidates([task("1", [anna]), task("2", [bob])], { "1": ["a"], "2": ["b"] })).toEqual([]);
  });
});

describe("batchNudgePrompt", () => {
  it("sends titles only, clipped and capped", () => {
    const titles = Array.from({ length: BATCH_NUDGE_MAX + 2 }, (_, i) => `Item ${i}`);
    titles[0] = "x".repeat(300);
    const prompt = batchNudgePrompt({ person: "Anna", titles, oldestDays: 9, sender: "Jo" });
    expect(prompt).toContain("Waiting on: Anna");
    expect(prompt).toContain(`- ${"x".repeat(200)}…`);
    expect(prompt).toContain(`Item ${BATCH_NUDGE_MAX - 1}`);
    expect(prompt).not.toContain(`Item ${BATCH_NUDGE_MAX}`);
    expect(prompt).toContain("Oldest waiting for: 9 day(s)");
    expect(prompt).toContain("Sender: Jo");
  });

  it("says 'a while' without a day count", () => {
    expect(batchNudgePrompt({ person: "Anna", titles: ["A"], oldestDays: null, sender: "" })).toContain("a while");
  });
});
