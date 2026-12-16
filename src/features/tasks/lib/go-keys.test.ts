import { describe, expect, it } from "vitest";
import { GO_SEQUENCE_MS, isGoSequence, isSequence } from "./go-keys";

describe("isGoSequence", () => {
  it("is true right after g", () => {
    expect(isGoSequence({ key: "g", at: 100 }, 400)).toBe(true);
  });

  it("is false after another key or nothing", () => {
    expect(isGoSequence({ key: "j", at: 100 }, 400)).toBe(false);
    expect(isGoSequence(null, 400)).toBe(false);
    // g with a modifier is recorded as "".
    expect(isGoSequence({ key: "", at: 100 }, 400)).toBe(false);
  });

  it("expires with the sequence window", () => {
    expect(isGoSequence({ key: "g", at: 100 }, 100 + GO_SEQUENCE_MS - 1)).toBe(true);
    expect(isGoSequence({ key: "g", at: 100 }, 100 + GO_SEQUENCE_MS)).toBe(false);
  });
});

describe("isSequence", () => {
  it("matches any first key within the window", () => {
    expect(isSequence({ key: "d", at: 100 }, "d", 300)).toBe(true);
    expect(isSequence({ key: "g", at: 100 }, "d", 300)).toBe(false);
    expect(isSequence({ key: "d", at: 100 }, "d", 100 + GO_SEQUENCE_MS)).toBe(false);
  });
});
