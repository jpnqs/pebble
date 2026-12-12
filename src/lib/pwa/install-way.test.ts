import { describe, expect, it } from "vitest";
import { installWayFor } from "./install-way";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";
const base = { standalone: false, hasPrompt: false, maxTouchPoints: 0 };

describe("installWayFor", () => {
  it("uses the browser's prompt when it offered one", () => {
    expect(installWayFor({ ...base, hasPrompt: true, userAgent: MAC_CHROME })).toBe("prompt");
  });
  it("explains Add to Home Screen on iPhone and iPad", () => {
    expect(installWayFor({ ...base, userAgent: IPHONE })).toBe("ios");
    // iPadOS reports itself as a Mac with touch.
    expect(installWayFor({ ...base, userAgent: MAC_SAFARI, maxTouchPoints: 5 })).toBe("ios");
  });
  it("explains Add to Dock in Safari on a Mac", () => {
    expect(installWayFor({ ...base, userAgent: MAC_SAFARI })).toBe("mac");
  });
  it("offers nothing when installed or not installable", () => {
    expect(installWayFor({ ...base, standalone: true, hasPrompt: true, userAgent: IPHONE })).toBeNull();
    expect(installWayFor({ ...base, userAgent: FIREFOX })).toBeNull();
    expect(installWayFor({ ...base, userAgent: MAC_CHROME })).toBeNull();
  });
});
