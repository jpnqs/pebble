import { describe, expect, it } from "vitest";
import { notesFingerprint, summaryMarkdown } from "./ai";

describe("notesFingerprint", () => {
  it("is stable and ignores surrounding whitespace", () => {
    expect(notesFingerprint("  Decide retry policy\n")).toBe(notesFingerprint("Decide retry policy"));
  });

  it("changes when the notes change", () => {
    expect(notesFingerprint("Decide retry policy")).not.toBe(notesFingerprint("Decide retry policy by Friday"));
    expect(notesFingerprint("ab")).not.toBe(notesFingerprint("ba"));
  });
});

describe("summaryMarkdown", () => {
  const labels = { decisions: "Decisions", open: "Open questions" };

  it("adds only the sections that have items", () => {
    expect(summaryMarkdown({ overview: "All good. ", decisions: [], openQuestions: [" Who owns it?"] }, labels)).toBe(
      "All good.\n\n**Open questions**\n- Who owns it?",
    );
  });
});
