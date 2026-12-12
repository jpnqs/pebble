import { describe, expect, it } from "vitest";
import { isResting, landingX, lobTo, MAX_THROW, stepBall, throwVelocity, type Ball } from "./ball";

const stage = { w: 800, floor: 500 };
const pebble = { x: 400, headY: 330, bodyY: 400, catchR: 60, bodyR: 90 };
const far = { ...pebble, x: -1000 };

function fly(ball: Ball, thrown: boolean, p = pebble, frames = 400) {
  let b = ball;
  for (let i = 0; i < frames; i++) {
    const { ball: next, event } = stepBall(b, 1 / 60, stage, p, thrown);
    b = next;
    if (event === "catch" || event === "bonk" || event === "floor") return { ball: b, event };
  }
  return { ball: b, event: null };
}

describe("ball", () => {
  it("is caught when it falls onto Pebble's head", () => {
    const from = { x: 700, y: 470 };
    const v = lobTo(from, pebble.x, pebble.headY, 0, 0);
    expect(fly({ ...from, ...v, r: 20 }, true).event).toBe("catch");
  });
  it("lands on the floor when thrown wide", () => {
    const from = { x: 700, y: 470 };
    const v = lobTo(from, 100, 450, 0, 0);
    expect(fly({ ...from, ...v, r: 20 }, true, far).event).toBe("floor");
  });
  it("bonks off Pebble when it can't be caught", () => {
    expect(fly({ x: 700, y: 400, vx: -900, vy: -100, r: 20 }, false).event).toBe("bonk");
  });
  it("comes to rest and stays in the stage", () => {
    let b: Ball = { x: 50, y: 100, vx: -600, vy: 0, r: 20 };
    for (let i = 0; i < 600; i++) b = stepBall(b, 1 / 60, stage, far, false).ball;
    expect(isResting(b, stage)).toBe(true);
    expect(b.x).toBeGreaterThanOrEqual(20);
  });
  it("predicts where a ball comes down", () => {
    const b: Ball = { x: 100, y: 400, vx: 300, vy: -900, r: 20 };
    const x = landingX(b, 400, stage)!;
    let s = b;
    while (!(s.vy > 0 && s.y >= 400)) s = stepBall(s, 1 / 240, stage, far, false).ball;
    expect(Math.abs(s.x - x)).toBeLessThan(8);
  });
  it("turns pointer samples into a capped throw", () => {
    expect(throwVelocity([{ x: 0, y: 0, t: 0 }, { x: 50, y: -50, t: 50 }])).toEqual({ vx: 1000, vy: -1000 });
    const fast = throwVelocity([{ x: 0, y: 0, t: 0 }, { x: 500, y: 0, t: 20 }]);
    expect(Math.hypot(fast.vx, fast.vy)).toBeCloseTo(MAX_THROW);
  });
});
