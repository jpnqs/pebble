import { describe, expect, it } from "vitest";
import { parseSpot, spotFromDrop, spotPosition, SPOT_MARGIN } from "./spot";

const viewport = { width: 1200, height: 800 };
const insets = { top: 0, bottom: 0 };

describe("buddy spot", () => {
  it("snaps to the nearer side at the dropped height", () => {
    expect(spotFromDrop({ left: 100, top: 400, width: 128, height: 128 }, viewport, 128, insets)).toEqual({
      side: "left",
      y: 0.5,
    });
    expect(spotFromDrop({ left: 900, top: 200, width: 128, height: 128 }, viewport, 128, insets).side).toBe("right");
  });

  it("keeps the buddy on screen and clear of the bars", () => {
    const bars = { top: 56, bottom: 72 };
    const high = spotFromDrop({ left: 10, top: -300, width: 64, height: 64 }, viewport, 64, bars);
    expect(spotPosition(high, viewport, 64, bars).top).toBe(56 + SPOT_MARGIN);
    const low = spotFromDrop({ left: 10, top: 5000, width: 64, height: 64 }, viewport, 64, bars);
    expect(spotPosition(low, viewport, 64, bars).top).toBe(800 - 72 - SPOT_MARGIN - 64);
  });

  it("places a spot against its side and follows the viewport height", () => {
    expect(spotPosition({ side: "right", y: 0.25 }, viewport, 128, insets)).toEqual({ left: 1200 - 128 - SPOT_MARGIN, top: 200 });
    expect(spotPosition({ side: "left", y: 0.25 }, { width: 400, height: 1000 }, 64, insets)).toEqual({ left: SPOT_MARGIN, top: 250 });
  });

  it("ignores malformed stored spots", () => {
    expect(parseSpot(null)).toBeNull();
    expect(parseSpot("nope")).toBeNull();
    expect(parseSpot(JSON.stringify({ side: "up", y: 0.3 }))).toBeNull();
    expect(parseSpot(JSON.stringify({ side: "left", y: 4 }))).toEqual({ side: "left", y: 1 });
  });
});
