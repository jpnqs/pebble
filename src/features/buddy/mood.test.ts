import { describe, expect, it } from "vitest";
import { moodOf } from "./mood";

const base = { thinking: 0, listening: 0, focus: false, idleMs: 60_000, hour: 14 };

describe("moodOf", () => {
  it("talks while the mic listens, even when Claude is busy", () => {
    expect(moodOf({ ...base, listening: 1, thinking: 1 })).toBe("talking");
  });
  it("thinks while a Claude request runs", () => {
    expect(moodOf({ ...base, thinking: 2 })).toBe("thinking");
  });
  it("works right after activity and in focus mode, rests otherwise", () => {
    expect(moodOf({ ...base, idleMs: 3_000 })).toBe("working");
    expect(moodOf({ ...base, focus: true })).toBe("working");
    expect(moodOf(base)).toBe("resting");
  });
  it("sleeps after a long pause, sooner late at night", () => {
    expect(moodOf({ ...base, idleMs: 6 * 60_000 })).toBe("sleeping");
    expect(moodOf({ ...base, hour: 23 })).toBe("sleeping");
    expect(moodOf({ ...base, hour: 23, idleMs: 5_000 })).toBe("working");
  });
});
