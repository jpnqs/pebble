import { describe, expect, it } from "vitest";
import { feltDays, feltSummary, MIN_LOGGED } from "./felt";

const week = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];

describe("feltDays", () => {
  it("bands each day by mood, with energy as the fallback", () => {
    const days = feltDays(week, [
      { date: "2026-12-07", mood: 5, energy: 1 },
      { date: "2026-12-08", mood: 2, energy: null },
      { date: "2026-12-09", mood: null, energy: 3 },
      { date: "2026-12-10", mood: null, energy: 4 },
      { date: "2026-12-11", mood: null, energy: null },
      { date: "2026-12-30", mood: 1, energy: 1 },
    ]);
    expect(days.map((d) => [d.band, d.from])).toEqual([
      ["good", "mood"],
      ["rough", "mood"],
      ["okay", "energy"],
      ["good", "energy"],
      [null, null],
      [null, null],
      [null, null],
    ]);
    expect(days.map((d) => d.date)).toEqual(week);
  });

  it("ignores values outside 1–5", () => {
    expect(feltDays(["2026-12-07"], [{ date: "2026-12-07", mood: 0, energy: 9 }])[0]!.band).toBeNull();
  });
});

describe("feltSummary", () => {
  it("counts good, okay and rough over logged days only", () => {
    const days = feltDays(week, [
      { date: "2026-12-07", mood: 4, energy: null },
      { date: "2026-12-08", mood: 2, energy: null },
      { date: "2026-12-09", mood: 1, energy: null },
      { date: "2026-12-10", mood: 5, energy: null },
      { date: "2026-12-12", mood: 3, energy: null },
    ]);
    expect(feltSummary(days)).toEqual({
      logged: 5,
      good: 2,
      okay: 1,
      rough: 2,
      roughDays: ["2026-12-08", "2026-12-09"],
      headline: true,
    });
  });

  it("shows no headline under three logged days in a week", () => {
    const two = feltDays(week, [
      { date: "2026-12-07", mood: 4, energy: null },
      { date: "2026-12-08", mood: null, energy: 5 },
    ]);
    expect(feltSummary(two).headline).toBe(false);
    expect(feltSummary(feltDays(week, [])).logged).toBe(0);
  });

  it("knows the thresholds for months and years", () => {
    expect(MIN_LOGGED).toEqual({ week: 3, month: 8, year: 30 });
    const seven = feltDays(week, week.map((date) => ({ date, mood: 4, energy: null })));
    expect(feltSummary(seven, "month").headline).toBe(false);
  });
});
