import { describe, expect, it } from "vitest";
import { mergeTaskMeetings, pickableMeetings } from "./task-meetings";

const a = { id: "a", title: "Kickoff", date: "2026-12-01" };
const b = { id: "b", title: "Retro", date: "2026-12-10" };
const c = { id: "c", title: "Alpha sync", date: "2026-12-10" };

describe("mergeTaskMeetings", () => {
  it("lists a meeting once, as the origin, when it is both", () => {
    expect(mergeTaskMeetings("a", [a, a, b])).toEqual([
      { ...b, origin: false },
      { ...a, origin: true },
    ]);
  });
  it("sorts newest first and puts the origin first within a day", () => {
    expect(mergeTaskMeetings("b", [a, c, b]).map((m) => m.id)).toEqual(["b", "c", "a"]);
  });
  it("handles no meetings and no origin", () => {
    expect(mergeTaskMeetings(null, [])).toEqual([]);
    expect(mergeTaskMeetings(null, [a])[0]?.origin).toBe(false);
  });
});

describe("pickableMeetings", () => {
  it("leaves out meetings already on the task and searches titles", () => {
    expect(pickableMeetings([a, b, c], [{ id: "b" }], "").map((m) => m.id)).toEqual(["c", "a"]);
    expect(pickableMeetings([a, b, c], [], "  ALPHA ").map((m) => m.id)).toEqual(["c"]);
    expect(pickableMeetings([a], [{ id: "a" }], "")).toEqual([]);
  });
});
