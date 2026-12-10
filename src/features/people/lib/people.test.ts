import { describe, expect, it } from "vitest";
import {
  addLink,
  hasExactName,
  initials,
  removeLink,
  searchPeople,
  setLinkFollowUp,
  setRole,
  sortLinks,
  toLinkInput,
} from "./people";
import type { PersonLink } from "./waiting";

describe("initials", () => {
  it("uses first and last word, or the first two letters", () => {
    expect(initials("Anna Schmidt")).toBe("AS");
    expect(initials("Anna Maria Schmidt")).toBe("AS");
    expect(initials("bob")).toBe("BO");
    expect(initials("platform-team")).toBe("PT");
    expect(initials("  ")).toBe("?");
  });
});

describe("searchPeople", () => {
  const list = [
    { name: "Zoë Müller", team: "Platform" },
    { name: "Anna", team: null },
    { name: "Hannah", team: "Data" },
    { name: "Platform team", team: null },
  ];

  it("returns everyone alphabetically without a query", () => {
    expect(searchPeople(list, "").map((p) => p.name)).toEqual(["Anna", "Hannah", "Platform team", "Zoë Müller"]);
  });

  it("ranks name prefix, then word prefix (incl. team), then substring; ignores accents", () => {
    expect(searchPeople(list, "an").map((p) => p.name)).toEqual(["Anna", "Hannah"]);
    expect(searchPeople(list, "plat").map((p) => p.name)).toEqual(["Platform team", "Zoë Müller"]);
    expect(searchPeople(list, "zoe").map((p) => p.name)).toEqual(["Zoë Müller"]);
    expect(searchPeople(list, "muller").map((p) => p.name)).toEqual(["Zoë Müller"]);
  });

  it("detects exact names", () => {
    expect(hasExactName(list, "anna")).toBe(true);
    expect(hasExactName(list, "zoe müller")).toBe(true);
    expect(hasExactName(list, "Ann")).toBe(false);
    expect(hasExactName(list, " ")).toBe(false);
  });
});

describe("link editing", () => {
  const today = "2026-12-10";
  const base: PersonLink[] = [{ id: "a", name: "Anna", role: "related", followUpDate: null }];

  it("adds once and removes", () => {
    const added = addLink(base, { id: "b", name: "Bob" });
    expect(added).toHaveLength(2);
    expect(addLink(added, { id: "b", name: "Bob" })).toBe(added);
    expect(removeLink(added, "a").map((l) => l.id)).toEqual(["b"]);
  });

  it("defaults the follow-up to +3 days when switching to waiting on, and clears it again", () => {
    const waiting = setRole(base, "a", "waiting_on", today);
    expect(waiting[0]).toEqual({ id: "a", name: "Anna", role: "waiting_on", followUpDate: "2026-12-13" });
    const kept = setRole(setLinkFollowUp(waiting, "a", "2026-12-24"), "a", "waiting_on", today);
    expect(kept[0]!.followUpDate).toBe("2026-12-24");
    expect(setRole(waiting, "a", "related", today)[0]).toEqual(base[0]);
  });

  it("sends temporary people by name and sorts waiting first", () => {
    const links: PersonLink[] = [
      { id: "temp-1", name: "New", role: "related", followUpDate: null },
      { id: "b", name: "Bob", role: "waiting_on", followUpDate: today },
    ];
    expect(toLinkInput(links, (id) => id.startsWith("temp-"))).toEqual([
      { name: "New", role: "related", followUpDate: null },
      { personId: "b", role: "waiting_on", followUpDate: today },
    ]);
    expect(sortLinks(links).map((l) => l.id)).toEqual(["b", "temp-1"]);
  });
});
