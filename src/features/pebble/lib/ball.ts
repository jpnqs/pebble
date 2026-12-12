/**
 * Ball physics for Pebble Mode, in stage pixels (y grows downwards). Pure (tested): the screen calls
 * `stepBall` every frame and reacts to what it returns.
 */

export const GRAVITY = 2200;
export const MAX_THROW = 2600;
/** Slower than this, a release is a drop, not a throw. */
export const MIN_THROW = 300;

export type Ball = { x: number; y: number; vx: number; vy: number; r: number };
/** Pebble's head (where catches happen) and body (what the ball bonks off). */
export type PebbleBody = { x: number; headY: number; bodyY: number; catchR: number; bodyR: number };
export type Stage = { w: number; floor: number };

export type BallEvent = "catch" | "bonk" | "floor" | "wall" | null;

/**
 * Moves a flying ball one step. `thrown` means it's on its way to Pebble: only then can it be caught.
 * Returns the moved ball and what happened (the first thing, if several did).
 */
export function stepBall(b: Ball, dt: number, stage: Stage, pebble: PebbleBody, thrown: boolean): { ball: Ball; event: BallEvent } {
  let { x, y, vx, vy } = b;
  const { r } = b;
  vy += GRAVITY * dt;
  x += vx * dt;
  y += vy * dt;
  let event: BallEvent = null;

  if (x < r || x > stage.w - r) {
    x = x < r ? r : stage.w - r;
    vx = -vx * 0.75;
    event = "wall";
  }
  if (y < r) {
    y = r;
    vy = Math.abs(vy) * 0.6;
  }

  // Caught: falling onto Pebble's head.
  if (thrown && vy > 0 && Math.hypot(x - pebble.x, y - pebble.headY) < pebble.catchR + r) {
    return { ball: { x, y, vx: 0, vy: 0, r }, event: "catch" };
  }
  // Bonk: bounces off Pebble's body.
  const dx = x - pebble.x;
  const dy = y - pebble.bodyY;
  const dist = Math.hypot(dx, dy);
  if (dist < pebble.bodyR + r && dist > 0) {
    const nx = dx / dist;
    const ny = dy / dist;
    const along = vx * nx + vy * ny;
    if (along < 0) {
      vx = (vx - 2 * along * nx) * 0.7;
      vy = (vy - 2 * along * ny) * 0.7;
    }
    x = pebble.x + nx * (pebble.bodyR + r);
    y = pebble.bodyY + ny * (pebble.bodyR + r);
    event = "bonk";
  }
  if (y > stage.floor - r) {
    y = stage.floor - r;
    const hard = vy > 120;
    vy = hard ? -vy * 0.5 : 0;
    vx *= hard ? 0.85 : 1 - Math.min(1, 2.5 * dt);
    if (event === null && hard) event = "floor";
  }
  return { ball: { x, y, vx, vy, r }, event };
}

/** At rest: on the floor and barely moving. */
export const isResting = (b: Ball, stage: Stage) => b.y >= stage.floor - b.r - 0.5 && Math.abs(b.vy) < 1 && Math.abs(b.vx) < 8;

/** Folds an x position back into the stage, as if it bounced off the walls. */
function fold(x: number, min: number, max: number) {
  const span = max - min;
  if (span <= 0) return min;
  let t = (x - min) % (2 * span);
  if (t < 0) t += 2 * span;
  return min + (t <= span ? t : 2 * span - t);
}

/** Where a flying ball will come down to height `y` (for Pebble to run there), or null if it won't. */
export function landingX(b: Ball, y: number, stage: Stage): number | null {
  // y(t) = b.y + vy t + g t²/2 = y  →  positive root, on the way down.
  const a = GRAVITY / 2;
  const disc = b.vy * b.vy - 4 * a * (b.y - y);
  if (disc < 0) return null;
  const t = (-b.vy + Math.sqrt(disc)) / (2 * a);
  if (t < 0) return null;
  return fold(b.x + b.vx * t, b.r, stage.w - b.r);
}

/** Release velocity from the last pointer samples (px and ms), capped. */
export function throwVelocity(samples: { x: number; y: number; t: number }[]): { vx: number; vy: number } {
  if (samples.length < 2) return { vx: 0, vy: 0 };
  const last = samples.at(-1)!;
  const first = samples.find((s) => last.t - s.t <= 90) ?? samples[0]!;
  const dt = Math.max(16, last.t - first.t) / 1000;
  let vx = (last.x - first.x) / dt;
  let vy = (last.y - first.y) / dt;
  const speed = Math.hypot(vx, vy);
  if (speed > MAX_THROW) {
    vx *= MAX_THROW / speed;
    vy *= MAX_THROW / speed;
  }
  return { vx, vy };
}

/** A keyboard throw from (x, y) that comes down near Pebble, `miss` (-1…1) off target. */
export function lobTo(from: { x: number; y: number }, targetX: number, targetY: number, miss: number, spread: number) {
  const T = 1.05;
  const vx = (targetX + miss * spread - from.x) / T;
  const vy = (targetY - from.y - (GRAVITY * T * T) / 2) / T;
  return { vx, vy };
}
