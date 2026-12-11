import { describe, expect, it } from "vitest";
import { parseSpot, spotFromDrop, spotPosition, SPOT_MARGIN } from "./spot";

const viewport = { width: 1200, height: 800 };
const insets = { top: 0, bottom: 0 };
const drop = (left: number, top: number, size = 128) => spotFromDrop({ left, top, width: size, height: size }, viewport, size, insets);

describe("buddy spot", () => {
  it("snaps to the nearest edge at the dropped point", () => {
    expect(drop(20, 400)).toEqual({ side: "left", at: 0.5 });
    expect(drop(1050, 300).side).toBe("right");
    expect(drop(600, 20)).toEqual({ side: "top", at: 0.5 });
    expect(drop(300, 660)).toEqual({ side: "bottom", at: 0.25 });
  });

  it("keeps the buddy on screen and clear of the bars", () => {
    const bars = { top: 56, bottom: 72 };
    const high = spotFromDrop({ left: 10, top: -300, width: 64, height: 64 }, viewport, 64, bars);
    expect(high.side).toBe("top");
    expect(spotPosition(high, viewport, 64, bars)).toEqual({ left: 10, top: 56 + SPOT_MARGIN });
    const low = spotFromDrop({ left: 600, top: 5000, width: 64, height: 64 }, viewport, 64, bars);
    expect(low.side).toBe("bottom");
    expect(spotPosition(low, viewport, 64, bars).top).toBe(800 - 72 - SPOT_MARGIN - 64);
  });

  it("places a spot against its edge and follows the viewport", () => {
    expect(spotPosition({ side: "right", at: 0.25 }, viewport, 128, insets)).toEqual({ left: 1200 - 128 - SPOT_MARGIN, top: 200 });
    expect(spotPosition({ side: "left", at: 0.25 }, { width: 400, height: 1000 }, 64, insets)).toEqual({ left: SPOT_MARGIN, top: 250 });
    expect(spotPosition({ side: "top", at: 0.5 }, viewport, 128, insets)).toEqual({ left: 600, top: SPOT_MARGIN });
    expect(spotPosition({ side: "bottom", at: 0.99 }, viewport, 128, insets)).toEqual({
      left: 1200 - 128 - SPOT_MARGIN,
      top: 800 - 128 - SPOT_MARGIN,
    });
  });

  it("reads older spots and ignores malformed ones", () => {
    expect(parseSpot(null)).toBeNull();
    expect(parseSpot("nope")).toBeNull();
    expect(parseSpot(JSON.stringify({ side: "up", at: 0.3 }))).toBeNull();
    expect(parseSpot(JSON.stringify({ side: "left", y: 0.4 }))).toEqual({ side: "left", at: 0.4 });
    expect(parseSpot(JSON.stringify({ side: "bottom", at: 4 }))).toEqual({ side: "bottom", at: 1 });
  });
});
