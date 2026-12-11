/**
 * Where the buddy sits after the user drags it: against the nearest edge of the screen (left, right,
 * top or bottom), at a point along that edge kept as a fraction of the viewport, so it stays put
 * across window sizes. Pure: tested in spot.test.ts.
 */

export type BuddySide = "left" | "right" | "top" | "bottom";
export type BuddySpot = {
  side: BuddySide;
  /** Position along the edge: the top edge's fraction of the height (left/right) or the left edge's fraction of the width (top/bottom). */
  at: number;
};

type Box = { left: number; top: number; width: number; height: number };
type Viewport = { width: number; height: number };
/** Space to keep free at the top and bottom (top bar, tab bar). */
export type Insets = { top: number; bottom: number };

export const SPOT_MARGIN = 8;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const vertical = (side: BuddySide) => side === "left" || side === "right";

/** Where the buddy's top-left corner may go. */
function bounds(size: number, viewport: Viewport, insets: Insets) {
  const minTop = insets.top + SPOT_MARGIN;
  const minLeft = SPOT_MARGIN;
  return {
    minTop,
    maxTop: Math.max(minTop, viewport.height - insets.bottom - SPOT_MARGIN - size),
    minLeft,
    maxLeft: Math.max(minLeft, viewport.width - SPOT_MARGIN - size),
  };
}

/** The spot a drop lands on: the nearest edge, at the dropped point along it (kept on screen). */
export function spotFromDrop(box: Box, viewport: Viewport, size: number, insets: Insets): BuddySpot {
  const b = bounds(size, viewport, insets);
  const left = clamp(box.left + (box.width - size) / 2, b.minLeft, b.maxLeft);
  const top = clamp(box.top + (box.height - size) / 2, b.minTop, b.maxTop);
  // Distance from the dropped spot to each edge it could sit against.
  const distance: Record<BuddySide, number> = {
    left: left - b.minLeft,
    right: b.maxLeft - left,
    top: top - b.minTop,
    bottom: b.maxTop - top,
  };
  const side = (Object.keys(distance) as BuddySide[]).reduce((a, s) => (distance[s] < distance[a] ? s : a));
  return vertical(side)
    ? { side, at: top / Math.max(1, viewport.height) }
    : { side, at: left / Math.max(1, viewport.width) };
}

/** Pixel position of a spot in the current viewport. */
export function spotPosition(spot: BuddySpot, viewport: Viewport, size: number, insets: Insets) {
  const b = bounds(size, viewport, insets);
  if (vertical(spot.side)) {
    return {
      left: spot.side === "left" ? b.minLeft : b.maxLeft,
      top: clamp(spot.at * viewport.height, b.minTop, b.maxTop),
    };
  }
  return {
    left: clamp(spot.at * viewport.width, b.minLeft, b.maxLeft),
    top: spot.side === "top" ? b.minTop : b.maxTop,
  };
}

const SIDES: readonly BuddySide[] = ["left", "right", "top", "bottom"];

/** Reads a stored spot, ignoring anything malformed (and reading the older `{ side, y }` shape). */
export function parseSpot(raw: string | null): BuddySpot | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { side?: unknown; at?: unknown; y?: unknown };
    const at = typeof v.at === "number" ? v.at : v.y;
    if (SIDES.includes(v.side as BuddySide) && typeof at === "number" && Number.isFinite(at)) {
      return { side: v.side as BuddySide, at: clamp(at, 0, 1) };
    }
  } catch {
    // fall through
  }
  return null;
}
