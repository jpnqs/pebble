/**
 * Recognises a drawn gesture from pointer points: a circle, a swipe up or down, or a side-to-side
 * wiggle. Pure (tested); thresholds are in CSS pixels.
 */

export type Gesture = "circle" | "up" | "down" | "wiggle";
export type Point = { x: number; y: number };

export function recognize(points: Point[]): Gesture | null {
  if (points.length < 4) return null;
  let length = 0;
  let turning = 0;
  let reversals = 0;
  let lastDir = 0;
  let prevAngle: number | null = null;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    if (i === 0) continue;
    const q = points[i - 1]!;
    const dx = p.x - q.x;
    const dy = p.y - q.y;
    const step = Math.hypot(dx, dy);
    if (step < 2) continue;
    length += step;
    const angle = Math.atan2(dy, dx);
    if (prevAngle !== null) {
      let d = angle - prevAngle;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      turning += d;
    }
    prevAngle = angle;
    if (Math.abs(dx) > 3) {
      const dir = Math.sign(dx);
      if (lastDir && dir !== lastDir) reversals++;
      lastDir = dir;
    }
  }
  if (length < 60) return null;
  const w = maxX - minX;
  const h = maxY - minY;
  const first = points[0]!;
  const last = points.at(-1)!;
  const closure = Math.hypot(last.x - first.x, last.y - first.y);
  if (Math.abs(turning) > Math.PI * 1.5 && closure < Math.max(w, h) * 0.6 && Math.min(w, h) > 30) return "circle";
  if (reversals >= 3 && w > h * 1.5) return "wiggle";
  const dy = last.y - first.y;
  const dx = last.x - first.x;
  if (Math.abs(dy) > 70 && Math.abs(dy) > Math.abs(dx) * 2) return dy < 0 ? "up" : "down";
  return null;
}
