import { describe, expect, it } from "vitest";
import { routineDay } from "./day";

describe("routineDay", () => {
  const today = "2026-12-11";

  it("keeps a run that crossed midnight on the day it was opened", () => {
    expect(routineDay("2026-12-10", today)).toBe("2026-12-10");
  });

  it("uses today for today, nothing, or anything malformed", () => {
    expect(routineDay(today, today)).toBe(today);
    expect(routineDay(undefined, today)).toBe(today);
    expect(routineDay("yesterday", today)).toBe(today);
    expect(routineDay(20261210, today)).toBe(today);
  });

  it("never writes further back than yesterday, or into the future", () => {
    expect(routineDay("2026-12-09", today)).toBe(today);
    expect(routineDay("2026-12-12", today)).toBe(today);
  });

  it("handles month and year boundaries", () => {
    expect(routineDay("2026-12-31", "2027-01-01")).toBe("2026-12-31");
    expect(routineDay("2026-02-28", "2026-03-01")).toBe("2026-02-28");
  });
});
