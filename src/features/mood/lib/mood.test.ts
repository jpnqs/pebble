import { describe, expect, it } from "vitest";
import {
  cleanTags,
  DEFAULT_WELLBEING,
  isMoodLevel,
  moodBand,
  needsCare,
  normalizeWellbeing,
  offerBreathe,
  reactionFor,
  showCheckInCard,
} from "./mood";

describe("mood levels", () => {
  it("accepts only 1–5", () => {
    expect([0, 1, 3, 5, 6, 2.5, "3", null].map(isMoodLevel)).toEqual([false, true, true, true, false, false, false, false]);
  });

  it("groups five faces into three bands", () => {
    expect([1, 2, 3, 4, 5].map((n) => moodBand(n as 1))).toEqual(["rough", "rough", "okay", "good", "good"]);
  });

  it("comforts on rough days and cheers on good ones", () => {
    expect([1, 2, 3, 4, 5].map((n) => reactionFor(n as 1))).toEqual(["comfort", "comfort", "nod", "cheer", "cheer"]);
  });
});

describe("cleanTags", () => {
  it("drops unknown tags and duplicates and keeps display order", () => {
    expect(cleanTags(["stressed", "moved", "nope", "moved", 3])).toEqual(["moved", "stressed"]);
    expect(cleanTags(null)).toEqual([]);
  });
});

describe("normalizeWellbeing", () => {
  it("fills in defaults", () => {
    expect(normalizeWellbeing(undefined)).toEqual(DEFAULT_WELLBEING);
    expect(normalizeWellbeing({ checkIn: "yes", dismissedOn: "today" })).toEqual(DEFAULT_WELLBEING);
  });

  it("keeps valid values", () => {
    expect(normalizeWellbeing({ checkIn: false, dismissedOn: "2026-12-14", careShownOn: "2026-12-01" })).toEqual({
      checkIn: false,
      dismissedOn: "2026-12-14",
      careShownOn: "2026-12-01",
    });
  });
});

describe("showCheckInCard", () => {
  const base = { settings: DEFAULT_WELLBEING, today: "2026-12-14", now: "09:00", morningTime: "08:30:00", answeredToday: false };

  it("shows after the morning time", () => {
    expect(showCheckInCard(base)).toBe(true);
    expect(showCheckInCard({ ...base, now: "08:29" })).toBe(false);
    expect(showCheckInCard({ ...base, now: "08:30" })).toBe(true);
  });

  it("hides once answered, dismissed today or switched off", () => {
    expect(showCheckInCard({ ...base, answeredToday: true })).toBe(false);
    expect(showCheckInCard({ ...base, settings: { ...DEFAULT_WELLBEING, dismissedOn: "2026-12-14" } })).toBe(false);
    expect(showCheckInCard({ ...base, settings: { ...DEFAULT_WELLBEING, dismissedOn: "2026-12-13" } })).toBe(true);
    expect(showCheckInCard({ ...base, settings: { ...DEFAULT_WELLBEING, checkIn: false } })).toBe(false);
  });
});

describe("offerBreathe", () => {
  it("offers a breath after rough or low, once a day", () => {
    expect(offerBreathe(1, "2026-12-14", null)).toBe(true);
    expect(offerBreathe(2, "2026-12-14", "2026-12-13")).toBe(true);
    expect(offerBreathe(2, "2026-12-14", "2026-12-14")).toBe(false);
  });

  it("never after okay, good or great", () => {
    expect([3, 4, 5].map((l) => offerBreathe(l as 3 | 4 | 5, "2026-12-14", null))).toEqual([false, false, false]);
  });
});

describe("needsCare", () => {
  const today = "2026-12-14";
  const days = (moods: (number | null)[]) => moods.map((mood, i) => ({ date: `2026-12-${String(14 - i).padStart(2, "0")}`, mood }));

  it("needs enough check-ins first", () => {
    expect(needsCare({ recent: days([1, 1, 2, 1]), today, careShownOn: null })).toBe(false);
  });

  it("speaks up when most check-ins were rough or low", () => {
    expect(needsCare({ recent: days([1, 2, 4, 1, 2]), today, careShownOn: null })).toBe(true);
    expect(needsCare({ recent: days([1, 2, 4, 3, 4]), today, careShownOn: null })).toBe(false);
  });

  it("ignores days without a check-in", () => {
    expect(needsCare({ recent: days([1, null, 2, null, 1, null, 2, 5]), today, careShownOn: null })).toBe(true);
  });

  it("only looks at the last two weeks", () => {
    const old = [{ date: "2026-11-30", mood: 1 }, { date: "2026-11-29", mood: 1 }];
    expect(needsCare({ recent: [...days([1, 2, 4, 4]), ...old], today, careShownOn: null })).toBe(false);
  });

  it("speaks up at most once in two weeks", () => {
    const recent = days([1, 1, 1, 1, 1]);
    expect(needsCare({ recent, today, careShownOn: "2026-12-05" })).toBe(false);
    expect(needsCare({ recent, today, careShownOn: "2026-11-30" })).toBe(true);
  });
});
