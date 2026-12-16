import { describe, expect, it } from "vitest";
import { latestDay, quietDays } from "./touched";

describe("latestDay", () => {
  it("picks the latest day and skips empties", () => {
    expect(latestDay(["2026-12-01", null, "2026-12-09", undefined, "2026-11-30"])).toBe("2026-12-09");
    expect(latestDay([null, undefined])).toBe(null);
  });
});

describe("quietDays", () => {
  const today = "2026-12-16";

  it("counts days since the latest touch once it's a week or more", () => {
    expect(quietDays(["2026-12-04", "2026-11-20"], today)).toBe(12);
    expect(quietDays(["2026-12-09"], today)).toBe(7);
  });

  it("says nothing when it's recent, unknown or in the future", () => {
    expect(quietDays(["2026-12-10", "2026-11-01"], today)).toBe(null);
    expect(quietDays([], today)).toBe(null);
    expect(quietDays(["2026-12-20"], today)).toBe(null);
  });
});
