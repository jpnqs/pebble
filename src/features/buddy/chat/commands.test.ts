import { describe, expect, it } from "vitest";
import { isSlash, matchCommands, parseSlash } from "./commands";

describe("parseSlash", () => {
  it("maps commands to widget specs", () => {
    expect(parseSlash("/today")).toEqual({ kind: "tasks", view: "today" });
    expect(parseSlash("/overdue")).toEqual({ kind: "tasks", view: "overdue" });
    expect(parseSlash("/week")).toEqual({ kind: "week_load", week: "this" });
    expect(parseSlash("/nextweek")).toEqual({ kind: "week_load", week: "next" });
    expect(parseSlash("/waiting")).toEqual({ kind: "waiting" });
    expect(parseSlash("/slipping")).toEqual({ kind: "slipping" });
  });
  it("reads days and names", () => {
    expect(parseSlash("/done")).toEqual({ kind: "done", days: 7 });
    expect(parseSlash("/done 30")).toEqual({ kind: "done", days: 30 });
    expect(parseSlash("/focus 12")).toEqual({ kind: "focus", days: 7 });
    expect(parseSlash("/mood 30")).toEqual({ kind: "mood", days: 30 });
    expect(parseSlash("/projects")).toEqual({ kind: "projects" });
    expect(parseSlash("/projects Home reno")).toEqual({ kind: "projects", project: "Home reno" });
  });
  it("ignores case and padding", () => {
    expect(parseSlash("  /Today ")).toEqual({ kind: "tasks", view: "today" });
  });
  it("returns null for unknown commands and plain text", () => {
    expect(parseSlash("/nope")).toBeNull();
    expect(parseSlash("what's on today?")).toBeNull();
    expect(parseSlash("see /today")).toBeNull();
  });
});

describe("isSlash", () => {
  it("tells unknown commands from plain messages", () => {
    expect(isSlash("/nope")).toBe(true);
    expect(isSlash("/")).toBe(true);
    expect(isSlash("hello /today")).toBe(false);
  });
});

describe("matchCommands", () => {
  it("lists all for a bare slash and filters by prefix", () => {
    expect(matchCommands("/").length).toBeGreaterThan(8);
    expect(matchCommands("/w").map((c) => c.name)).toEqual(["week", "waiting"]);
    expect(matchCommands("/zzz")).toEqual([]);
  });
  it("stops once an argument is typed or it isn't a command", () => {
    expect(matchCommands("/done 30")).toEqual([]);
    expect(matchCommands("hi")).toEqual([]);
  });
});
