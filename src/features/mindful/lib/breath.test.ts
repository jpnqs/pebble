import { describe, expect, it } from "vitest";
import { BREATH_PATTERNS, cycleMs, lungsAfter, parseBreathPrefs, phaseAt, sessionCycles, sessionMs } from "./breath";

describe("breath patterns", () => {
  it("measures a cycle", () => {
    expect(cycleMs(BREATH_PATTERNS.calm)).toBe(10_000);
    expect(cycleMs(BREATH_PATTERNS.box)).toBe(16_000);
    expect(cycleMs(BREATH_PATTERNS.relax)).toBe(19_000);
  });

  it("ends sessions on whole cycles close to the wanted length", () => {
    expect(sessionCycles(BREATH_PATTERNS.calm, 1)).toBe(6);
    expect(sessionMs(BREATH_PATTERNS.calm, 1)).toBe(60_000);
    // 60 / 16 = 3.75 → 4 cycles
    expect(sessionCycles(BREATH_PATTERNS.box, 1)).toBe(4);
    // 180 / 19 = 9.47 → 9 cycles
    expect(sessionMs(BREATH_PATTERNS.relax, 3)).toBe(171_000);
    expect(sessionCycles([30, 0, 30, 0], 0)).toBe(1);
  });

  it("finds the phase and skips zero-length holds", () => {
    expect(phaseAt(BREATH_PATTERNS.calm, 0)).toEqual({ phase: "in", cycle: 0, remainingMs: 4000, phaseMs: 4000 });
    expect(phaseAt(BREATH_PATTERNS.calm, 4000)).toMatchObject({ phase: "out", remainingMs: 6000 });
    expect(phaseAt(BREATH_PATTERNS.calm, 9999)).toMatchObject({ phase: "out", remainingMs: 1 });
    expect(phaseAt(BREATH_PATTERNS.calm, 10_000)).toMatchObject({ phase: "in", cycle: 1 });
    expect(phaseAt(BREATH_PATTERNS.box, 13_000)).toMatchObject({ phase: "holdOut", remainingMs: 3000 });
    expect(phaseAt(BREATH_PATTERNS.relax, 5000)).toMatchObject({ phase: "holdIn", remainingMs: 6000 });
    expect(phaseAt(BREATH_PATTERNS.calm, -50)).toMatchObject({ phase: "in", cycle: 0 });
  });

  it("knows when the lungs are full", () => {
    expect(lungsAfter("in")).toBe("full");
    expect(lungsAfter("holdIn")).toBe("full");
    expect(lungsAfter("out")).toBe("empty");
    expect(lungsAfter("holdOut")).toBe("empty");
  });

  it("falls back field by field on bad saved prefs", () => {
    expect(parseBreathPrefs(null)).toEqual({ pattern: "calm", minutes: 1 });
    expect(parseBreathPrefs({ pattern: "box", minutes: 3 })).toEqual({ pattern: "box", minutes: 3 });
    expect(parseBreathPrefs({ pattern: "nope", minutes: 2 })).toEqual({ pattern: "calm", minutes: 2 });
    expect(parseBreathPrefs({ pattern: "relax", minutes: 7 })).toEqual({ pattern: "relax", minutes: 1 });
  });
});
