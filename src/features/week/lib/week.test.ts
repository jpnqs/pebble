import { describe, expect, it } from "vitest";
import {
  capacityLevel,
  containsDay,
  dropId,
  estimatesByDay,
  formatWeekRange,
  isSamePlace,
  nearestInDirection,
  parseDropId,
  placementFor,
  resolveWeekStart,
  weekColumns,
  weekDayInfo,
  weekHref,
} from "./week";

const TODAY = "2026-12-10"; // a Thursday

describe("resolveWeekStart", () => {
  it("defaults to this week", () => {
    expect(resolveWeekStart(undefined, TODAY, 1)).toBe("2026-12-07");
    expect(resolveWeekStart(undefined, TODAY, 0)).toBe("2026-12-06");
  });
  it("snaps any day to its week start", () => {
    expect(resolveWeekStart("2026-12-17", TODAY, 1)).toBe("2026-12-14");
    expect(resolveWeekStart(["2027-01-01"], TODAY, 1)).toBe("2026-12-28");
  });
  it("understands next / prev", () => {
    expect(resolveWeekStart("next", TODAY, 1)).toBe("2026-12-14");
    expect(resolveWeekStart("prev", TODAY, 1)).toBe("2026-11-30");
  });
  it("ignores garbage", () => {
    expect(resolveWeekStart("2026-13-45", TODAY, 1)).toBe("2026-12-07");
    expect(resolveWeekStart("tomorrow", TODAY, 1)).toBe("2026-12-07");
    expect(resolveWeekStart("", TODAY, 1)).toBe("2026-12-07");
  });
});

describe("weekHref", () => {
  it("omits the param for this week", () => {
    expect(weekHref("2026-12-07", "2026-12-07")).toBe("/week");
    expect(weekHref("2026-12-14", "2026-12-07")).toBe("/week?week=2026-12-14");
  });
});

describe("formatWeekRange", () => {
  it("keeps one month compact", () => {
    expect(formatWeekRange("2026-12-07")).toBe("7–13 December");
  });
  it("names both months across a month boundary", () => {
    expect(formatWeekRange("2026-11-30")).toBe("30 November – 6 December");
  });
  it("adds years across a year boundary", () => {
    expect(formatWeekRange("2026-12-28")).toBe("28 Dec 2026 – 3 Jan 2027");
  });
});

describe("weekDayInfo / containsDay", () => {
  it("marks today and past days", () => {
    const days = weekDayInfo("2026-12-07", TODAY);
    expect(days).toHaveLength(7);
    expect(days.filter((d) => d.isPast).map((d) => d.date)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
    expect(days.find((d) => d.isToday)?.date).toBe(TODAY);
  });
  it("knows whether a day is in a week", () => {
    expect(containsDay("2026-12-07", "2026-12-13")).toBe(true);
    expect(containsDay("2026-12-07", "2026-12-14")).toBe(false);
  });
});

describe("estimates and capacity", () => {
  it("sums estimates per day, ignoring the tray", () => {
    const sums = estimatesByDay([
      { scheduledDate: "2026-12-08", estimateMin: 30 },
      { scheduledDate: "2026-12-08", estimateMin: null },
      { scheduledDate: "2026-12-08", estimateMin: 45 },
      { scheduledDate: null, estimateMin: 60 },
    ]);
    expect(sums.get("2026-12-08")).toBe(75);
    expect(sums.size).toBe(1);
  });
  it("caps the fill and flags overflow", () => {
    expect(capacityLevel(120, 240)).toEqual({ ratio: 0.5, over: false });
    expect(capacityLevel(300, 240)).toEqual({ ratio: 1, over: true });
    expect(capacityLevel(0, 0)).toEqual({ ratio: 0, over: false });
    expect(capacityLevel(10, 0)).toEqual({ ratio: 1, over: true });
  });
});

describe("drop targets", () => {
  it("round-trips ids", () => {
    for (const target of [
      { kind: "day", date: "2026-12-08" },
      { kind: "week", weekStart: "2026-12-07" },
      { kind: "inbox" },
    ] as const) {
      expect(parseDropId(dropId(target))).toEqual(target);
    }
    expect(parseDropId("day:nope")).toBeNull();
    expect(parseDropId(null)).toBeNull();
    expect(parseDropId(3)).toBeNull();
  });
  it("maps targets to placements", () => {
    expect(placementFor({ kind: "day", date: "2026-12-08" })).toEqual({ kind: "date", date: "2026-12-08" });
    expect(placementFor({ kind: "week", weekStart: "2026-12-07" })).toEqual({ kind: "week", weekStart: "2026-12-07" });
    expect(placementFor({ kind: "inbox" })).toEqual({ kind: "inbox" });
  });
  it("detects no-op drops", () => {
    const onDay = { list: "active", scheduledDate: "2026-12-08", scheduledWeek: null };
    const inTray = { list: "active", scheduledDate: null, scheduledWeek: "2026-12-07" };
    const inbox = { list: "inbox", scheduledDate: null, scheduledWeek: null };
    expect(isSamePlace(onDay, { kind: "day", date: "2026-12-08" })).toBe(true);
    expect(isSamePlace(onDay, { kind: "day", date: "2026-12-09" })).toBe(false);
    expect(isSamePlace(onDay, { kind: "week", weekStart: "2026-12-07" })).toBe(false);
    expect(isSamePlace(inTray, { kind: "week", weekStart: "2026-12-07" })).toBe(true);
    expect(isSamePlace(inbox, { kind: "inbox" })).toBe(true);
    expect(isSamePlace(inbox, { kind: "day", date: "2026-12-08" })).toBe(false);
  });
});

describe("nearestInDirection", () => {
  // Tray across the top, three day columns below it.
  const tray = { left: 0, top: 0, width: 300, height: 50 };
  const cols = [0, 1, 2].map((i) => ({ key: `d${i}`, box: { left: i * 100, top: 60, width: 100, height: 400 } }));
  const boxes = [{ key: "tray", box: tray }, ...cols];

  it("walks along columns", () => {
    expect(nearestInDirection(cols[0]!.box, boxes, "right")).toBe("d1");
    expect(nearestInDirection(cols[1]!.box, boxes, "left")).toBe("d0");
    expect(nearestInDirection(cols[2]!.box, boxes, "right")).toBeNull();
  });
  it("jumps between tray and days", () => {
    expect(nearestInDirection(cols[1]!.box, boxes, "up")).toBe("tray");
    expect(nearestInDirection(tray, boxes, "down")).toBe("d1");
    expect(nearestInDirection(tray, boxes, "up")).toBeNull();
  });
});

describe("weekColumns", () => {
  it("keeps past days with tasks wide enough for a title, shrinks empty ones, widens today", () => {
    // Week of Mon 7 Dec, today Thu 10 Dec: Mon has tasks, Tue/Wed are empty.
    const cols = weekColumns(weekDayInfo("2026-12-07", TODAY), (d) => d === "2026-12-07").split(" ");
    expect(cols).toEqual([
      "minmax(7rem,0.6fr)",
      "minmax(3.75rem,0.3fr)",
      "minmax(3.75rem,0.3fr)",
      "minmax(0,1.25fr)",
      "minmax(0,1fr)",
      "minmax(0,1fr)",
      "minmax(0,1fr)",
    ]);
  });

  it("never lets a past day with tasks shrink to zero", () => {
    const cols = weekColumns(weekDayInfo("2026-11-30", TODAY), () => true).split(" ");
    expect(cols.every((c) => c === "minmax(7rem,0.6fr)")).toBe(true);
  });
});
