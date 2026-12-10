import { describe, expect, it } from "vitest";
import { pickTodayCard, reviewDateOf, type CardInput } from "./card";

// 2026-12-10 is a Thursday; the week (Monday start) begins 2026-12-07; review day Friday (5).
const base: CardInput = {
  now: "07:00",
  today: "2026-12-10",
  weekday: 4,
  weekStart: "2026-12-07",
  weekStartsOn: 1,
  morningTime: "08:30:00",
  eveningTime: "17:30:00",
  weeklyReviewDay: 5,
  morningDone: false,
  eveningDone: false,
  weekReviewed: false,
  runsToday: [],
  custom: [],
};
const at = (now: string, extra: Partial<CardInput> = {}) => pickTodayCard({ ...base, now, ...extra });

describe("pickTodayCard", () => {
  it("shows nothing before the morning time", () => {
    expect(at("07:00")).toBeNull();
  });

  it("suggests the morning plan after the morning time", () => {
    expect(at("08:30")).toEqual({ kind: "morning" });
  });

  it("hides the morning card once done or dismissed for today", () => {
    expect(at("09:00", { morningDone: true })).toBeNull();
    expect(at("09:00", { runsToday: [{ routineKey: "morning", completed: false, dismissed: true }] })).toBeNull();
    expect(at("09:00", { runsToday: [{ routineKey: "morning", completed: true, dismissed: false }] })).toBeNull();
  });

  it("keeps the morning card while a run is only paused", () => {
    expect(at("09:00", { runsToday: [{ routineKey: "morning", completed: false, dismissed: false }] })).toEqual({
      kind: "morning",
    });
  });

  it("switches to the evening wrap-up after the evening time", () => {
    expect(at("18:00")).toEqual({ kind: "evening" });
    expect(at("18:00", { eveningDone: true })).toBeNull();
  });

  it("offers the weekly review on the review day after the evening, once the evening is closed", () => {
    const friday = { today: "2026-12-11", weekday: 5 };
    expect(at("12:00", { ...friday, morningDone: true })).toBeNull();
    expect(at("18:00", friday)).toEqual({ kind: "evening" });
    expect(at("18:00", { ...friday, eveningDone: true })).toEqual({ kind: "weekly" });
    expect(at("18:00", { ...friday, eveningDone: true, weekReviewed: true })).toBeNull();
  });

  it("keeps offering the weekly review later in the week until done or dismissed", () => {
    const saturday = { today: "2026-12-12", weekday: 6 };
    expect(at("07:00", saturday)).toEqual({ kind: "weekly" });
    expect(at("07:00", { ...saturday, runsToday: [{ routineKey: "weekly", completed: false, dismissed: true }] })).toBeNull();
  });

  it("shows custom routines scheduled for today's weekday once their time has come", () => {
    const custom = [
      { id: "r1", name: "Sprint prep", weekdays: [4], time: "10:00:00", active: true },
      { id: "r2", name: "Other day", weekdays: [1], time: null, active: true },
      { id: "r3", name: "Paused", weekdays: [4], time: null, active: false },
    ];
    expect(at("09:30", { morningDone: true, custom })).toBeNull();
    expect(at("10:00", { morningDone: true, custom })).toEqual({ kind: "custom", id: "r1", name: "Sprint prep" });
    expect(
      at("10:00", { morningDone: true, custom, runsToday: [{ routineKey: "r1", completed: true, dismissed: false }] }),
    ).toBeNull();
  });

  it("shows at most one card, morning before custom routines", () => {
    const custom = [{ id: "r1", name: "Anytime", weekdays: [4], time: null, active: true }];
    expect(at("09:00", { custom })).toEqual({ kind: "morning" });
  });
});

describe("reviewDateOf", () => {
  it("finds the review day inside the week", () => {
    expect(reviewDateOf("2026-12-07", 1, 5)).toBe("2026-12-11");
    expect(reviewDateOf("2026-12-07", 1, 0)).toBe("2026-12-13");
    expect(reviewDateOf("2026-12-06", 0, 5)).toBe("2026-12-11");
  });
});
