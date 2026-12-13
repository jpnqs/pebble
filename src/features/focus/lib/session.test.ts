import { describe, expect, it } from "vitest";
import {
  elapsedMs,
  extend,
  formatClock,
  isOver,
  minutesOf,
  orderCandidates,
  parseSession,
  pause,
  remainingMs,
  resume,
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
});

describe("formatClock", () => {
  it("shows minutes and seconds, hours when needed", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(24 * MIN + 13_000)).toBe("24:13");
    expect(formatClock(62 * MIN + 5_000)).toBe("1:02:05");
    expect(formatClock(-5)).toBe("00:00");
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
