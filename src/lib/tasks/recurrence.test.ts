import { describe, expect, it } from "vitest";
import { describeRule, nextOccurrence, RECURRENCE_PRESETS } from "./recurrence";

describe("nextOccurrence", () => {
  it("daily → next day", () => {
    expect(nextOccurrence(RECURRENCE_PRESETS.daily, "2026-12-10", "2026-12-10")).toBe("2026-12-11");
  });

  it("weekdays skip the weekend", () => {
    // 2026-12-11 is a Friday
    expect(nextOccurrence(RECURRENCE_PRESETS.weekdays, "2026-12-11", "2026-12-11")).toBe("2026-12-14");
  });

  it("weekly keeps the anchor weekday even when completed late", () => {
    // anchored Monday 2026-12-07, completed Thursday 2026-12-10 → next Monday
    expect(nextOccurrence(RECURRENCE_PRESETS.weekly, "2026-12-07", "2026-12-10")).toBe("2026-12-14");
  });

  it("accepts an RRULE: prefix and BYDAY", () => {
    expect(nextOccurrence("RRULE:FREQ=WEEKLY;BYDAY=MO", "2026-12-10", "2026-12-10")).toBe("2026-12-14");
  });

  it("returns null for invalid rules", () => {
    expect(nextOccurrence("nonsense", "2026-12-10", "2026-12-10")).toBeNull();
  });
});

describe("describeRule", () => {
  it("describes presets", () => {
    expect(describeRule(RECURRENCE_PRESETS.weekly)).toBe("every week");
  });
});
