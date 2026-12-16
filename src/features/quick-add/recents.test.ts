import { describe, expect, it } from "vitest";
import { parseRecents, recallStep, rememberEntry } from "./recents";

describe("rememberEntry", () => {
  it("puts the entry first, deduped and trimmed", () => {
    expect(rememberEntry(["b", "a"], " a ")).toEqual(["a", "b"]);
    expect(rememberEntry(["b"], "c")).toEqual(["c", "b"]);
  });

  it("ignores blank entries and keeps at most max", () => {
    expect(rememberEntry(["a"], "  ")).toEqual(["a"]);
    expect(rememberEntry(["c", "b", "a"], "d", 3)).toEqual(["d", "c", "b"]);
  });
});

describe("parseRecents", () => {
  it("reads a stored list and drops junk", () => {
    expect(parseRecents('["a", 1, "", "b"]')).toEqual(["a", "b"]);
    expect(parseRecents("{nope")).toEqual([]);
    expect(parseRecents('{"a":1}')).toEqual([]);
    expect(parseRecents(null)).toEqual([]);
  });
});

describe("recallStep", () => {
  const recents = ["newest", "older", "oldest"];

  it("walks up from an empty field and back down", () => {
    expect(recallStep("", -1, recents, 1)).toBe(0);
    expect(recallStep("newest", 0, recents, 1)).toBe(1);
    expect(recallStep("older", 1, recents, -1)).toBe(0);
    expect(recallStep("newest", 0, recents, -1)).toBe(-1);
  });

  it("stops at both ends", () => {
    expect(recallStep("oldest", 2, recents, 1)).toBeNull();
    expect(recallStep("", -1, recents, -1)).toBeNull();
    expect(recallStep("", -1, [], 1)).toBeNull();
  });

  it("leaves typed or edited text alone", () => {
    expect(recallStep("call mom", -1, recents, 1)).toBeNull();
    expect(recallStep("newest!", 0, recents, 1)).toBeNull();
  });
});
