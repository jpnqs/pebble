/**
 * Where the buddy sits after the user drags it: against the left or right side of the screen, at a
 * height kept as a fraction of the viewport (so it stays put across window sizes). Pure: tested in
 * spot.test.ts.
 */

export type BuddySpot = { side: "left" | "right"; /** Top edge as a fraction of the viewport height. */ y: number };

type Box = { left: number; top: number; width: number; height: number };
type Viewport = { width: number; height: number };
/** Space to keep free at the top and bottom (top bar, tab bar). */
export type Insets = { top: number; bottom: number };

export const SPOT_MARGIN = 8;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Highest and lowest top edge the buddy may have. */
function topRange(size: number, viewport: Viewport, insets: Insets) {
  const min = insets.top + SPOT_MARGIN;
  const max = Math.max(min, viewport.height - insets.bottom - SPOT_MARGIN - size);
  return { min, max };
}

/** The spot a drop lands on: the nearer side, at the dropped height (kept on screen). */
export function spotFromDrop(box: Box, viewport: Viewport, size: number, insets: Insets): BuddySpot {
  const centerX = box.left + box.width / 2;
  const { min, max } = topRange(size, viewport, insets);
  const top = clamp(box.top + (box.height - size) / 2, min, max);
  return { side: centerX < viewport.width / 2 ? "left" : "right", y: top / Math.max(1, viewport.height) };
}

/** Pixel position of a spot in the current viewport. */
export function spotPosition(spot: BuddySpot, viewport: Viewport, size: number, insets: Insets) {
  const { min, max } = topRange(size, viewport, insets);
  return {
    left: spot.side === "left" ? SPOT_MARGIN : Math.max(SPOT_MARGIN, viewport.width - size - SPOT_MARGIN),
    top: clamp(spot.y * viewport.height, min, max),
  };
}

/** Reads a stored spot, ignoring anything malformed. */
export function parseSpot(raw: string | null): BuddySpot | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<BuddySpot>;
    if ((v.side === "left" || v.side === "right") && typeof v.y === "number" && Number.isFinite(v.y)) {
      return { side: v.side, y: clamp(v.y, 0, 1) };
    }
  } catch {
    // fall through
  }
  return null;
}
