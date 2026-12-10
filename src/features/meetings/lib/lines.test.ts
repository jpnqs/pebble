import { describe, expect, it } from "vitest";
import {
  isConverted,
  isConvertible,
  lineAt,
  linesInSelection,
  markConverted,
  parseActionLine,
  previewMarkdown,
  replaceRange,
  stripListMarker,
} from "./lines";

describe("stripListMarker", () => {
  it.each([
    ["- Send spec", "", "Send spec"],
    ["* Send spec", "", "Send spec"],
    ["+ Send spec", "", "Send spec"],
    ["1. Send spec", "", "Send spec"],
    ["2) Send spec", "", "Send spec"],
    ["- [ ] Send spec", "", "Send spec"],
    ["- [x] Send spec", "", "Send spec"],
    ["[ ] Send spec", "", "Send spec"],
    ["  - Send spec", "  ", "Send spec"],
    ["Send spec", "", "Send spec"],
    ["-5 degrees", "", "-5 degrees"],
  ])("%j", (line, indent, text) => {
    expect(stripListMarker(line)).toEqual({ indent, text });
  });
});

describe("markConverted / isConverted", () => {
  it("normalises the marker and keeps indentation", () => {
    expect(markConverted("  * [ ] Do it")).toBe("  - [→] Do it");
    expect(markConverted("Do it")).toBe("- [→] Do it");
    expect(markConverted("1. Do it")).toBe("- [→] Do it");
  });

  it("detects converted lines", () => {
    expect(isConverted("- [→] Do it")).toBe(true);
    expect(isConverted("  - [→] Do it")).toBe(true);
    expect(isConverted("[→] Do it")).toBe(true);
    expect(isConverted("- [ ] Do it")).toBe(false);
    expect(isConverted("Do → it")).toBe(false);
  });

  it("is idempotent", () => {
    const once = markConverted("- Do it");
    expect(markConverted(once)).toBe(once);
  });
});

describe("isConvertible", () => {
  it.each([
    ["- Send spec", true],
    ["", false],
    ["   ", false],
    ["- ", false],
    ["- [ ]", false],
    ["## Decisions", false],
    ["- [→] Send spec", false],
    ["#hashtag idea", true],
  ])("%j → %s", (line, expected) => {
    expect(isConvertible(line)).toBe(expected);
  });
});

describe("parseActionLine", () => {
  it("strips markers and keeps plain text", () => {
    expect(parseActionLine("- [ ] Review gateway spec")).toEqual({ title: "Review gateway spec", mentions: [] });
  });

  it("links @mentions as related and keeps the name in the title", () => {
    expect(parseActionLine("- Ask @anna about the API, cc @Bob.")).toEqual({
      title: "Ask anna about the API, cc Bob.",
      mentions: [
        { name: "anna", role: "related" },
        { name: "Bob", role: "related" },
      ],
    });
  });

  it("supports quoted names", () => {
    expect(parseActionLine('Sync with @"Anna Berg"')).toEqual({
      title: "Sync with Anna Berg",
      mentions: [{ name: "Anna Berg", role: "related" }],
    });
  });

  it.each([
    ["API keys from @waiting:bob", "API keys from bob"],
    ["wait @bob for API keys", "wait bob for API keys"],
    ["Waiting on @bob: API keys", "Waiting on bob: API keys"],
    ["waiting for @bob", "waiting for bob"],
  ])("waiting on: %j", (line, title) => {
    expect(parseActionLine(line)).toEqual({ title, mentions: [{ name: "bob", role: "waiting_on" }] });
  });

  it("dedupes names and prefers waiting on", () => {
    expect(parseActionLine("@bob to send, wait @Bob").mentions).toEqual([{ name: "Bob", role: "waiting_on" }]);
  });

  it("ignores e-mail addresses", () => {
    expect(parseActionLine("Mail anna@example.com").mentions).toEqual([]);
  });
});

describe("line ranges", () => {
  const text = "first\nsecond line\n\nlast";

  it("finds the line around a caret", () => {
    expect(lineAt(text, 0)).toEqual({ start: 0, end: 5 });
    expect(lineAt(text, 5)).toEqual({ start: 0, end: 5 });
    expect(lineAt(text, 6)).toEqual({ start: 6, end: 17 });
    expect(lineAt(text, 18)).toEqual({ start: 18, end: 18 });
    expect(lineAt(text, text.length)).toEqual({ start: 19, end: 23 });
  });

  it("handles a leading empty line", () => {
    expect(lineAt("\nabc", 0)).toEqual({ start: 0, end: 0 });
    expect(lineAt("\nabc", 1)).toEqual({ start: 1, end: 4 });
  });

  it("lists lines of a selection", () => {
    expect(linesInSelection(text, 2, 8)).toEqual([
      { start: 0, end: 5 },
      { start: 6, end: 17 },
    ]);
    expect(linesInSelection(text, 6, 23)).toHaveLength(3);
  });

  it("replaces a range", () => {
    expect(replaceRange(text, { start: 6, end: 17 }, "- [→] second line")).toBe("first\n- [→] second line\n\nlast");
  });
});

describe("previewMarkdown", () => {
  it("renders converted markers as arrows", () => {
    expect(previewMarkdown("- [→] Do it\n  * [→] Nested\n- [ ] Open")).toBe("- → Do it\n  * → Nested\n- [ ] Open");
  });
});
