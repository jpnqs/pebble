import { describe, expect, it } from "vitest";
import { highlightSegments, notesSnippet, plainNotes, searchWords } from "./highlight";

describe("searchWords", () => {
  it("splits, lowercases and dedupes", () => {
    expect(searchWords("  Gateway  memo gateway ")).toEqual(["gateway", "memo"]);
  });

  it("returns nothing for queries too short to search", () => {
    expect(searchWords("a")).toEqual([]);
    expect(searchWords("   ")).toEqual([]);
  });
});

describe("highlightSegments", () => {
  it("marks every hit, case-insensitively", () => {
    expect(highlightSegments("Gateway decision memo", ["gateway", "memo"])).toEqual([
      { text: "Gateway", hit: true },
      { text: " decision ", hit: false },
      { text: "memo", hit: true },
    ]);
  });

  it("merges overlapping hits and repeats", () => {
    expect(highlightSegments("abcabc", ["bc", "ca"])).toEqual([
      { text: "a", hit: false },
      { text: "bcabc", hit: true },
    ]);
  });

  it("leaves text without words alone", () => {
    expect(highlightSegments("Plan", [])).toEqual([{ text: "Plan", hit: false }]);
    expect(highlightSegments("Plan", ["zzz"])).toEqual([{ text: "Plan", hit: false }]);
  });
});

describe("plainNotes", () => {
  it("drops Markdown markers but keeps the words", () => {
    expect(plainNotes("# Plan\n- **Bring** `slides`\n> quote\n1. first\n- [ ] snake_case item")).toBe(
      "Plan Bring slides quote first snake_case item",
    );
  });
});

describe("notesSnippet", () => {
  const notes = "We meet on Tuesday at the usual place.\n\nBring the slides about the gateway rollout and the budget.";

  it("shows the notes around the first hit the title lacks", () => {
    expect(notesSnippet("Plan dinner", notes, ["gateway"], 20)).toBe("…slides about the gateway rollout and the…");
  });

  it("is null when the title already explains the hit", () => {
    expect(notesSnippet("Gateway rollout", notes, ["gateway"])).toBeNull();
  });

  it("is null without notes or hits", () => {
    expect(notesSnippet("x", "", ["gateway"])).toBeNull();
    expect(notesSnippet("x", notes, ["kafka"])).toBeNull();
  });

  it("doesn't add ellipses at the edges", () => {
    expect(notesSnippet("x", "Tuesday works", ["tuesday"], 40)).toBe("Tuesday works");
  });
});
