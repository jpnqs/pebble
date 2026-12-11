import { describe, expect, it } from "vitest";
import { paletteScore } from "./palette-score";

describe("paletteScore", () => {
  it("ranks a project above loose matches", () => {
    const project = paletteScore("Open project: Payments platform", "pay");
    expect(project).toBeGreaterThan(0);
    expect(paletteScore("Capture (keep open)", "pay")).toBe(0);
    expect(paletteScore("Start evening wrap-up", "pay")).toBe(0);
  });
  it("prefers label prefix over word start over substring", () => {
    const prefix = paletteScore("Today", "to");
    const word = paletteScore("Go to Today", "to");
    const sub = paletteScore("Settings", "tin");
    expect(prefix).toBeGreaterThan(word);
    expect(word).toBeGreaterThan(sub);
  });
  it("uses keywords", () => {
    expect(paletteScore("focus-mode", "zen", ["Focus mode", "zen", "calm"])).toBeGreaterThan(0);
  });
  it("matches every word of a multi-word query", () => {
    expect(paletteScore("Open meeting: Payments sync", "pay sync")).toBeGreaterThan(0);
  });
  it("allows loose matches only for very short queries", () => {
    expect(paletteScore("Go to Inbox", "gi")).toBeGreaterThan(0);
    expect(paletteScore("Go to Inbox", "gix")).toBe(0);
  });
});
