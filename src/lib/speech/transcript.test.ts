import { describe, expect, it } from "vitest";
import { newTranscript, readResults, type SpeechResult } from "./transcript";

const r = (transcript: string, isFinal = true): SpeechResult => ({ isFinal, 0: { transcript } });

describe("readResults", () => {
  it("uses each finished phrase once (Chrome)", () => {
    const state = newTranscript();
    expect(readResults([r("buy milk")], state, false)).toEqual({ finals: ["buy milk"], interim: "" });
    expect(readResults([r("buy milk"), r(" call anna", false)], state, false)).toEqual({ finals: [], interim: "call anna" });
    expect(readResults([r("buy milk"), r("call anna")], state, false)).toEqual({ finals: ["call anna"], interim: "" });
  });

  it("keeps only the new part of repeated, growing results (iOS)", () => {
    const state = newTranscript();
    expect(readResults([r("buy milk")], state, true).finals).toEqual(["buy milk"]);
    // Safari re-sends the first phrase grown, at a new index.
    expect(readResults([r("buy milk"), r("Buy milk and eggs")], state, true).finals).toEqual(["and eggs"]);
    expect(readResults([r("buy milk"), r("Buy milk and eggs"), r("buy milk and eggs")], state, true).finals).toEqual([]);
    expect(readResults([r("buy milk and eggs tomorrow", false)], newTranscript(), true).interim).toBe("buy milk and eggs tomorrow");
  });

  it("shows only what's new while still hearing it (iOS)", () => {
    const state = newTranscript();
    readResults([r("buy milk")], state, true);
    expect(readResults([r("buy milk"), r("buy milk and", false)], state, true).interim).toBe("and");
  });
});
