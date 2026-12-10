import { describe, expect, it } from "vitest";
import { groupMeetings, initials, matchPerson } from "./group";

describe("groupMeetings", () => {
  const today = "2026-12-10"; // Thursday
  const m = (id: string, date: string) => ({ id, date });

  it("puts today first, then upcoming ascending, then past weeks descending", () => {
    const groups = groupMeetings(
      [m("a", "2026-12-01"), m("b", "2026-12-12"), m("c", "2026-12-10"), m("d", "2026-12-08"), m("e", "2026-12-11"), m("f", "2026-12-07")],
      today,
      1,
    );
    expect(groups.map((g) => [g.kind, "weekStart" in g ? g.weekStart : null, g.items.map((i) => i.id)])).toEqual([
      ["today", null, ["c"]],
      ["upcoming", null, ["e", "b"]],
      ["week", "2026-12-07", ["d", "f"]],
      ["week", "2026-11-30", ["a"]],
    ]);
  });

  it("respects the week start", () => {
    const groups = groupMeetings([m("a", "2026-12-06"), m("b", "2026-12-07")], today, 0);
    expect(groups).toEqual([{ kind: "week", weekStart: "2026-12-06", items: [m("b", "2026-12-07"), m("a", "2026-12-06")] }]);
  });

  it("returns nothing for no meetings", () => {
    expect(groupMeetings([], today, 1)).toEqual([]);
  });
});

describe("initials", () => {
  it.each([
    ["Anna Berg", "AB"],
    ["anna", "A"],
    ["Anna Maria Berg", "AB"],
    ["  ", "?"],
  ])("%j → %s", (name, expected) => expect(initials(name)).toBe(expected));
});

describe("matchPerson", () => {
  const people = [
    { id: "1", name: "Anna Berg" },
    { id: "2", name: "Anna Klein" },
    { id: "3", name: "Bob" },
    { id: "4", name: "Carla Diaz" },
  ];

  it("matches exact names case-insensitively", () => {
    expect(matchPerson("bob", people)?.id).toBe("3");
    expect(matchPerson("Anna_Berg", people)?.id).toBe("1");
  });

  it("matches a unique first name or prefix", () => {
    expect(matchPerson("carla", people)?.id).toBe("4");
    expect(matchPerson("car", people)?.id).toBe("4");
  });

  it("returns null when ambiguous unless one candidate attends", () => {
    expect(matchPerson("anna", people)).toBeNull();
    expect(matchPerson("anna", people, new Set(["2"]))?.id).toBe("2");
  });

  it("returns null for unknown people", () => {
    expect(matchPerson("dave", people)).toBeNull();
  });
});
