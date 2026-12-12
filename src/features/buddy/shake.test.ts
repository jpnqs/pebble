import { describe, expect, it } from "vitest";
import { createShakeDetector, SHAKE, type MotionSample } from "./shake";

/** Samples every 20ms that swing between +a and -a on x (a shake), or stay near rest. */
function samples(from: number, ms: number, swing: (i: number) => number): MotionSample[] {
  return Array.from({ length: ms / 20 }, (_, i) => ({ x: swing(i), y: 0, z: 9.8, t: from + i * 20 }));
}
const shaking = (from: number, ms = 1000) => samples(from, ms, (i) => (Math.floor(i / 4) % 2 ? 14 : -14));
const count = (detect: (s: MotionSample) => boolean, list: MotionSample[]) => list.filter(detect).length;

describe("shake detection", () => {
  it("notices a real shake once, then rests", () => {
    const detect = createShakeDetector();
    expect(count(detect, shaking(0, 1000))).toBe(1);
    // Still shaking during the rest: no second reaction.
    expect(count(detect, shaking(1000, 1500))).toBe(0);
    // After the rest, a new shake counts again.
    expect(count(detect, shaking(1000 + SHAKE.restMs + 500, 1000))).toBe(1);
  });

  it("ignores walking, small wobbles and a single bump", () => {
    const detect = createShakeDetector();
    expect(count(detect, samples(0, 3000, (i) => Math.sin(i / 3) * 4))).toBe(0);
    // One hard bump (putting the phone down).
    expect(count(detect, [...samples(4000, 200, () => 0), ...samples(4200, 40, (i) => (i ? 0 : 30)), ...samples(4240, 400, () => 0)])).toBe(0);
  });

  it("needs the jolts close together", () => {
    const detect = createShakeDetector();
    // Four jolts spread over four seconds.
    const spread = [0, 1, 2, 3].flatMap((n) => samples(n * 1300, 60, (i) => (i === 1 ? 30 : 0)));
    expect(count(detect, spread)).toBe(0);
  });
});
