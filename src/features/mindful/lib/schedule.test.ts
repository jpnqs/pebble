import { describe, expect, it } from "vitest";
import {
  acknowledge,
  AWAY_MS,
  clockIn,
  DEFAULT_MINDFUL,
  freshState,
  inBlock,
  inWindow,
  normalizeMindful,
  parseState,
  pauseToday,
  resume,
  snooze,
  tick,
  windowFromBlocks,
  type Clock,
  type MindfulSettings,
} from "./schedule";

const MIN = 60_000;
const settings: MindfulSettings = {
  ...DEFAULT_MINDFUL,
  reminders: {
    breathe: { on: true, everyMin: 90 },
    stand: { on: true, everyMin: 50 },
    walk: { on: false, everyMin: 120 },
  },
};
// A Tuesday at 10:00.
const clock = (minutes = 600, weekday = 2, date = "2026-12-15"): Clock => ({ date, minutes, weekday });

/** Ticks every minute for `minutes`, like the host does, and returns the last result. */
function run(start: number, minutes: number, s = settings, state = freshState(start), busy = false) {
  let result = { state, due: null as ReturnType<typeof tick>["due"] };
  for (let i = 1; i <= minutes; i++) {
    result = tick({ settings: s, clock: clock(600 + i), state: result.state, now: start + i * MIN, busy });
  }
  return result;
}

describe("normalizeMindful", () => {
  it("fills an empty value with defaults (all reminders off)", () => {
    expect(normalizeMindful({})).toEqual(DEFAULT_MINDFUL);
    expect(normalizeMindful(null)).toEqual(DEFAULT_MINDFUL);
  });

  it("keeps valid fields and drops bad ones", () => {
    const got = normalizeMindful({
      windowStart: "08:15",
      windowEnd: "25:00",
      days: [5, 1, 1, 9, "x"],
      reminders: { stand: { on: true, everyMin: 30 }, walk: { on: "yes", everyMin: 5 } },
    });
    expect(got.windowStart).toBe("08:15");
    expect(got.windowEnd).toBe("17:00");
    expect(got.days).toEqual([1, 5]);
    expect(got.reminders.stand).toEqual({ on: true, everyMin: 30 });
    expect(got.reminders.walk).toEqual({ on: false, everyMin: 120 });
  });
});

describe("clockIn", () => {
  it("reads the wall clock in a timezone", () => {
    // 2026-12-15 08:30 UTC is 09:30 in Berlin, a Tuesday.
    expect(clockIn("Europe/Berlin", new Date("2026-12-15T08:30:00Z"))).toEqual({ date: "2026-12-15", minutes: 570, weekday: 2 });
    expect(clockIn("America/New_York", new Date("2026-12-15T03:00:00Z"))).toEqual({ date: "2026-12-14", minutes: 1320, weekday: 1 });
  });

  it("falls back to the device timezone for an unknown one", () => {
    expect(() => clockIn("Not/AZone", new Date())).not.toThrow();
  });
});

describe("inWindow / inBlock", () => {
  it("respects days and hours", () => {
    expect(inWindow(settings, clock(540))).toBe(true);
    expect(inWindow(settings, clock(1020))).toBe(false);
    expect(inWindow(settings, clock(600, 6))).toBe(false);
  });

  it("supports a window past midnight", () => {
    const night = { ...settings, windowStart: "22:00", windowEnd: "02:00" };
    expect(inWindow(night, clock(23 * 60))).toBe(true);
    expect(inWindow(night, clock(60))).toBe(true);
    expect(inWindow(night, clock(12 * 60))).toBe(false);
  });

  it("finds timed blocks", () => {
    expect(inBlock([{ start: 600, end: 630 }], 615)).toBe(true);
    expect(inBlock([{ start: 600, end: 630 }], 630)).toBe(false);
  });
});

describe("tick", () => {
  const t0 = Date.UTC(2026, 11, 15, 9);

  it("nudges once the interval has passed, and keeps it due", () => {
    expect(run(t0, 49).due).toBeNull();
    expect(run(t0, 50).due).toBe("stand");
    expect(run(t0, 55).due).toBe("stand");
  });

  it("picks the bigger break when several are due", () => {
    const both = { ...settings, reminders: { ...settings.reminders, walk: { on: true, everyMin: 50 } } };
    expect(run(t0, 50, both).due).toBe("walk");
  });

  it("waits while busy, then nudges", () => {
    const busy = run(t0, 60, settings, freshState(t0), true);
    expect(busy.due).toBeNull();
    expect(tick({ settings, clock: clock(661), state: busy.state, now: t0 + 61 * MIN, busy: false }).due).toBe("stand");
  });

  it("counts time away as a break", () => {
    const before = run(t0, 40);
    const back = tick({ settings, clock: clock(700), state: before.state, now: t0 + 40 * MIN + AWAY_MS + 1, busy: false });
    expect(back.due).toBeNull();
    expect(back.state.since.stand).toBe(t0 + 40 * MIN + AWAY_MS + 1);
  });

  it("restarts counting outside the window", () => {
    const evening = tick({ settings, clock: clock(1100), state: freshState(t0 - 500 * MIN), now: t0, busy: false });
    expect(evening.due).toBeNull();
    expect(evening.state.since.breathe).toBe(t0);
  });

  it("stays quiet while snoozed and on a paused day", () => {
    const due = run(t0, 50);
    const snoozed = snooze(due.state, t0 + 50 * MIN);
    const during = tick({ settings, clock: clock(655), state: snoozed, now: t0 + 55 * MIN, busy: false });
    expect(during.due).toBeNull();
    expect(tick({ settings, clock: clock(661), state: during.state, now: t0 + 61 * MIN, busy: false }).due).toBe("stand");

    const paused = pauseToday(due.state, "2026-12-15");
    expect(tick({ settings, clock: clock(651), state: paused, now: t0 + 51 * MIN, busy: false }).due).toBeNull();
    // The pause ends with the day.
    const tomorrow = tick({ settings, clock: clock(600, 3, "2026-12-16"), state: paused, now: t0 + 51 * MIN, busy: false });
    expect(tomorrow.state.pausedOn).toBeNull();
  });
});

describe("acknowledge / resume / parseState", () => {
  it("restarts the moment taken; a walk counts as standing", () => {
    const s = snooze(freshState(0), 100);
    const walked = acknowledge(s, "walk", 500);
    expect(walked.since).toEqual({ breathe: 0, stand: 500, walk: 500 });
    expect(walked.snoozedUntil).toBe(0);
    expect(acknowledge(s, "breathe", 500).since).toEqual({ breathe: 500, stand: 0, walk: 0 });
  });

  it("resumes with a clean slate", () => {
    const paused = pauseToday(freshState(0), "2026-12-15");
    expect(resume(paused, 900)).toMatchObject({ pausedOn: null, since: { breathe: 900, stand: 900, walk: 900 } });
  });

  it("parses bad stored state safely", () => {
    expect(parseState("nope", 42)).toEqual({ since: { breathe: 42, stand: 42, walk: 42 }, snoozedUntil: 0, lastSeen: 0, pausedOn: null });
    expect(parseState({ since: { stand: 7 }, pausedOn: "2026-12-15" }, 42)).toMatchObject({ since: { stand: 7, walk: 42 }, pausedOn: "2026-12-15" });
  });
});

describe("windowFromBlocks", () => {
  it("spans from the first start to the last end", () => {
    expect(windowFromBlocks([{ start: 600, end: 660 }, { start: 9 * 60 + 30, end: 10 * 60 }, { start: 14 * 60, end: 16 * 60 + 15 }])).toEqual({
      windowStart: "09:30",
      windowEnd: "16:15",
    });
  });

  it("stays inside the day", () => {
    expect(windowFromBlocks([{ start: 23 * 60, end: 24 * 60 }])).toEqual({ windowStart: "23:00", windowEnd: "23:59" });
  });

  it("has nothing to offer without timed tasks", () => {
    expect(windowFromBlocks([])).toBeNull();
    expect(windowFromBlocks([{ start: 24 * 60, end: 24 * 60 }])).toBeNull();
  });
});
