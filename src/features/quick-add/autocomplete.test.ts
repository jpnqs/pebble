import { describe, expect, it } from "vitest";
import { applySuggestion, filterOptions, findTrigger, formatName, formatPhaseToken } from "./autocomplete";
import { buildCreateInput } from "./build-input";
import { parseQuickAdd } from "./parse";

describe("autocomplete", () => {
  it("finds the #/@ word under the caret", () => {
    expect(findTrigger("Fix #plat", 9)).toMatchObject({ kind: "project", prefix: "#", start: 4, end: 9, query: "plat" });
    expect(findTrigger("Ask @", 5)).toMatchObject({ kind: "person", query: "" });
    expect(findTrigger("Ask @waiting:an", 15)).toMatchObject({ kind: "person", prefix: "@waiting:", start: 4, query: "an" });
    expect(findTrigger("mail a@b", 8)).toBeNull();
    expect(findTrigger("Fix #plat now", 13)).toBeNull();
  });

  it("completes private !@ mentions and keeps the !", () => {
    const trigger = findTrigger("Call !@an", 9);
    expect(trigger).toMatchObject({ kind: "person", prefix: "!@", start: 5, end: 9, query: "an" });
    const next = applySuggestion("Call !@an", trigger!, "Anna Weber");
    expect(next.text).toBe("Call !@Anna-Weber ");
    expect(parseQuickAdd(next.text, { today: "2026-12-10", weekStartsOn: 1 }).privatePeople).toEqual(["Anna Weber"]);
  });

  it("filters by prefix first, then substring", () => {
    const opts = [{ name: "Home office" }, { name: "Platform" }, { name: "Office move" }];
    expect(filterOptions(opts, "off").map((o) => o.name)).toEqual(["Office move", "Home office"]);
    expect(filterOptions(opts, "home-of").map((o) => o.name)).toEqual(["Home office"]);
  });

  it("formats names so the parser reads them back", () => {
    expect(formatName("anna")).toBe("anna");
    expect(formatName("Q1 Launch")).toBe("Q1-Launch");
    expect(formatName("Jean-Luc")).toBe('"Jean-Luc"');
    for (const name of ["Q1 Launch", "Jean-Luc", "anna", "Home office"]) {
      const r = parseQuickAdd(`x #${formatName(name)}`, { today: "2026-12-10", weekStartsOn: 1 });
      expect(r.projectName).toBe(name);
    }
  });

  it("replaces the trigger word and moves the caret after it", () => {
    const text = "Fix #pla tomorrow";
    const trig = findTrigger(text, 8)!;
    expect(applySuggestion(text, trig, "Home office")).toEqual({ text: "Fix #Home-office tomorrow", caret: 17 });
  });
});

describe("buildCreateInput", () => {
  const today = { today: "2026-12-10", weekStartsOn: 1 };

  it("defaults apply when the text has no tokens; tokens win", () => {
    const defaults = { placement: { kind: "today" as const }, projectId: "p1", projectName: "Home" };
    const plain = buildCreateInput(parseQuickAdd("Water plants", today), defaults);
    expect(plain.input).toMatchObject({ title: "Water plants", placement: { kind: "today" }, projectId: "p1" });
    const typed = buildCreateInput(parseQuickAdd("Water plants tomorrow #garden", today), defaults);
    expect(typed.input).toMatchObject({ placement: { kind: "tomorrow" }, projectName: "garden" });
    expect(typed.input.projectId).toBeUndefined();
  });

  it("falls back to the inbox and maps known projects to ids", () => {
    const r = buildCreateInput(parseQuickAdd("Spec #platform", today), {}, [{ id: "x", name: "Platform" }]);
    expect(r.input).toMatchObject({ placement: { kind: "inbox" }, projectId: "x" });
    expect(r.projectName).toBe("Platform");
  });

  it("links people with roles", () => {
    const r = buildCreateInput(parseQuickAdd("Numbers @ben wait @anna", today), { people: ["Ben", "Carl"] });
    expect(r.input.people).toEqual([
      { name: "anna", role: "waiting_on" },
      { name: "ben", role: "related" },
      { name: "Carl", role: "related" },
    ]);
  });
});

describe("formatPhaseToken", () => {
  it("joins simple names with a hyphen", () => {
    expect(formatPhaseToken("Q1 Launch", "Build")).toBe("Q1-Launch-Build");
  });
  it("quotes the whole token when a name needs quotes", () => {
    expect(formatPhaseToken("Board QA — busy", "Design")).toBe('"Board QA — busy-Design"');
  });
});
