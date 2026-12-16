import { describe, expect, it } from "vitest";
import { routineDraft } from "./routine-draft";

describe("routineDraft", () => {
  let n = 0;
  const id = () => `s${++n}`;

  it("turns titles into steps, in order, without blanks or repeats", () => {
    n = 0;
    const draft = routineDraft("  Weekly sync ", ["Send notes", "  ", "Book room", "send  notes", "Update board"], id);
    expect(draft).toEqual({
      name: "Weekly sync",
      steps: [
        { id: "s1", title: "Send notes" },
        { id: "s2", title: "Book room" },
        { id: "s3", title: "Update board" },
      ],
      weekdays: [],
      time: null,
      active: true,
    });
  });

  it("stays within the editor's limits", () => {
    const draft = routineDraft("x".repeat(200), Array.from({ length: 60 }, (_, i) => `${i} ${"y".repeat(250)}`), id);
    expect(draft.name).toHaveLength(120);
    expect(draft.steps).toHaveLength(50);
    expect(draft.steps[0]!.title).toHaveLength(200);
  });
});
