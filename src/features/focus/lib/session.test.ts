import { describe, expect, it } from "vitest";
import {
  elapsedMs,
  extend,
  formatClock,
  isOver,
  markCheered,
  minutesOf,
  needsCheer,
  orderCandidates,
  parseSession,
  pause,
  remainingMs,
  resume,
  settle,
  startSession,
} from "./session";

const MIN = 60_000;
const task = { id: "t1", title: "Write report" };

describe("focus session timing", () => {
  it("counts focused time and what's left on the timer", () => {
    const s = startSession(task, 25, 0);
    expect(elapsedMs(s, 10 * MIN)).toBe(10 * MIN);
    expect(remainingMs(s, 10 * MIN)).toBe(15 * MIN);
    expect(isOver(s, 24 * MIN)).toBe(false);
    expect(isOver(s, 25 * MIN)).toBe(true);
    expect(remainingMs(s, 40 * MIN)).toBe(0);
  });

  it("has no end when open-ended", () => {
    const s = startSession(task, null, 0);
    expect(remainingMs(s, 300 * MIN)).toBeNull();
    expect(isOver(s, 300 * MIN)).toBe(false);
  });

  it("leaves pauses out", () => {
    let s = startSession(task, 25, 0);
    s = pause(s, 5 * MIN);
    expect(elapsedMs(s, 9 * MIN)).toBe(5 * MIN);
    expect(pause(s, 7 * MIN)).toBe(s);
    s = resume(s, 10 * MIN);
    expect(s.pausedMs).toBe(5 * MIN);
    expect(elapsedMs(s, 12 * MIN)).toBe(7 * MIN);
    expect(resume(s, 13 * MIN)).toBe(s);
  });

  it("keeps going for a few more minutes", () => {
    const s = extend(pause(startSession(task, 25, 0), 25 * MIN), 26 * MIN);
    expect(s.pausedAt).toBeNull();
    expect(s.plannedMin).toBe(35);
    expect(remainingMs(s, 26 * MIN)).toBe(10 * MIN);
  });

  it("rounds saved minutes", () => {
    const s = startSession(task, null, 0);
    expect(minutesOf(s, 29_000)).toBe(0);
    expect(minutesOf(s, 90_000)).toBe(2);
    expect(minutesOf(s, 50 * MIN + 10_000)).toBe(50);
  });

  it("caps a forgotten open-ended session at a day", () => {
    expect(minutesOf(startSession(task, null, 0), 3 * 24 * 60 * MIN)).toBe(24 * 60);
  });
});

describe("settle", () => {
  it("stops the clock where the timer ran out", () => {
    const s = settle(startSession(task, 25, 0), 70 * MIN);
    expect(s.pausedAt).toBe(25 * MIN);
    expect(elapsedMs(s, 90 * MIN)).toBe(25 * MIN);
    expect(isOver(s, 90 * MIN)).toBe(true);
  });

  it("counts only the timer's length when saving late", () => {
    expect(minutesOf(startSession(task, 25, 0), 3 * 60 * MIN)).toBe(25);
    // Pauses before the end still don't count.
    const paused = resume(pause(startSession(task, 25, 0), 10 * MIN), 20 * MIN);
    expect(minutesOf(paused, 3 * 60 * MIN)).toBe(25);
  });

  it("leaves running, paused and open-ended sessions alone", () => {
    const running = startSession(task, 25, 0);
    expect(settle(running, 10 * MIN)).toBe(running);
    const paused = pause(running, 30 * MIN);
    expect(settle(paused, 60 * MIN)).toBe(paused);
    const open = startSession(task, null, 0);
    expect(settle(open, 600 * MIN)).toBe(open);
  });

  it("keeps going from the end of the timer, not from when you came back", () => {
    const s = extend(settle(startSession(task, 25, 0), 60 * MIN), 60 * MIN);
    expect(s.plannedMin).toBe(35);
    expect(remainingMs(s, 60 * MIN)).toBe(10 * MIN);
  });
});

describe("formatClock", () => {
  it("shows minutes and seconds, hours when needed", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(24 * MIN + 13_000)).toBe("24:13");
    expect(formatClock(62 * MIN + 5_000)).toBe("1:02:05");
    expect(formatClock(-5)).toBe("00:00");
  });
});

describe("Time's up, once", () => {
  it("cheers once per timer, also across a reload", () => {
    const s = startSession(task, 25, 0);
    expect(needsCheer(s, 10 * MIN)).toBe(false);
    expect(needsCheer(s, 25 * MIN)).toBe(true);
    const cheered = markCheered(settle(s, 30 * MIN));
    expect(needsCheer(cheered, 40 * MIN)).toBe(false);
    // What a reload reads back from the device.
    const reloaded = parseSession(JSON.parse(JSON.stringify(cheered)))!;
    expect(needsCheer(reloaded, 60 * MIN)).toBe(false);
  });

  it("cheers again when the extra minutes run out", () => {
    const cheered = markCheered(settle(startSession(task, 25, 0), 25 * MIN));
    const more = extend(cheered, 26 * MIN);
    expect(needsCheer(more, 30 * MIN)).toBe(false);
    expect(needsCheer(more, 36 * MIN)).toBe(true);
  });

  it("never cheers an open-ended session", () => {
    expect(needsCheer(startSession(task, null, 0), 600 * MIN)).toBe(false);
  });
});

describe("parseSession", () => {
  it("accepts a saved session and rejects junk", () => {
    const s = startSession(task, 50, 1000);
    expect(parseSession(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(parseSession(null)).toBeNull();
    expect(parseSession({ ...s, plannedMin: 0 })).toBeNull();
    expect(parseSession({ ...s, startedAt: "x" })).toBeNull();
    expect(parseSession({ ...s, pausedAt: "x" })).toBeNull();
    // Saved before "cheered" was kept: reads as not cheered yet.
    const old: Partial<typeof s> = { ...s };
    delete old.cheeredMin;
    expect(parseSession(old)?.cheeredMin).toBeNull();
  });
});

describe("orderCandidates", () => {
  it("puts focus tasks first and leftovers last, keeping list order", () => {
    const list = [
      { id: "a", title: "a", focus: false, leftover: true },
      { id: "b", title: "b", focus: false, leftover: false },
      { id: "c", title: "c", focus: true, leftover: false },
      { id: "d", title: "d", focus: false, leftover: false },
    ];
    expect(orderCandidates(list).map((c) => c.id)).toEqual(["c", "b", "d", "a"]);
  });
});
