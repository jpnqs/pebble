import { describe, expect, it } from "vitest";
import { dayBoundsIn } from "@/lib/dates";
import { placementPatch, weekdayDate, whereIs } from "./placement";

const ctx = { today: "2026-12-10", weekStartsOn: 1 }; // a Thursday

describe("placementPatch", () => {
  it("schedules today and keeps time/focus only on the same day", () => {
    expect(placementPatch({ kind: "today" }, ctx)).toEqual({
      list: "active",
      scheduledDate: "2026-12-10",
      scheduledWeek: null,
      scheduledTime: null,
      focusDate: null,
    });
    const current = { scheduledDate: "2026-12-10", scheduledTime: "09:00", focusDate: "2026-12-10" };
    expect(placementPatch({ kind: "today" }, ctx, current)).toMatchObject({ scheduledTime: "09:00", focusDate: "2026-12-10" });
    expect(placementPatch({ kind: "tomorrow" }, ctx, current)).toMatchObject({
      scheduledDate: "2026-12-11",
      scheduledTime: null,
      focusDate: null,
    });
  });

  it("puts this week / next week into the week tray", () => {
    expect(placementPatch({ kind: "thisWeek" }, ctx)).toMatchObject({ scheduledWeek: "2026-12-07", scheduledDate: null });
    expect(placementPatch({ kind: "nextWeek" }, ctx)).toMatchObject({ scheduledWeek: "2026-12-14" });
  });

  it("clears scheduling for inbox and someday", () => {
    expect(placementPatch({ kind: "someday" }, ctx)).toMatchObject({ list: "someday", scheduledDate: null, scheduledWeek: null });
    expect(placementPatch({ kind: "inbox" }, ctx)).toMatchObject({ list: "inbox" });
  });
});

describe("whereIs", () => {
  it("classifies tasks", () => {
    expect(whereIs({ list: "inbox", scheduledDate: null, scheduledWeek: null }, ctx)).toBe("inbox");
    expect(whereIs({ list: "active", scheduledDate: "2026-12-10", scheduledWeek: null }, ctx)).toBe("today");
    expect(whereIs({ list: "active", scheduledDate: "2026-12-09", scheduledWeek: null }, ctx)).toBe("overdue");
    expect(whereIs({ list: "active", scheduledDate: null, scheduledWeek: "2026-12-07" }, ctx)).toBe("week");
    expect(whereIs({ list: "active", scheduledDate: null, scheduledWeek: null }, ctx)).toBe("anytime");
  });
});

describe("dayBoundsIn", () => {
  it("uses the user's timezone", () => {
    const [start, end] = dayBoundsIn("2026-12-10", "Europe/Berlin");
    expect(start.toISOString()).toBe("2026-12-09T23:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-10T23:00:00.000Z");
  });
});

describe("weekdayDate", () => {
  // Wednesday 16 Dec 2026.
  const monday = { today: "2026-12-16", weekStartsOn: 1 };
  const sunday = { today: "2026-12-16", weekStartsOn: 0 };

  it("picks this week's day when it is today or later", () => {
    expect(weekdayDate(3, monday)).toBe("2026-12-16");
    expect(weekdayDate(5, monday)).toBe("2026-12-18");
    expect(weekdayDate(7, monday)).toBe("2026-12-20");
  });

  it("goes to next week when the day has passed", () => {
    expect(weekdayDate(1, monday)).toBe("2026-12-21");
    expect(weekdayDate(2, monday)).toBe("2026-12-22");
  });

  it("counts from the user's week start", () => {
    expect(weekdayDate(1, sunday)).toBe("2026-12-20");
    expect(weekdayDate(4, sunday)).toBe("2026-12-16");
    expect(weekdayDate(6, sunday)).toBe("2026-12-18");
  });
});
