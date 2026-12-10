import { describe, expect, it } from "vitest";
import { DEFAULT_BLOCK_MIN, layoutTimeline, minutesToTime, timeToMinutes, visibleRange } from "./timeline";

const task = (id: string, scheduledTime: string | null, estimateMin: number | null = null) => ({
  id,
  scheduledTime,
  estimateMin,
});

describe("time conversion", () => {
  it("parses Postgres and short times", () => {
    expect(timeToMinutes("09:30:00")).toBe(570);
    expect(timeToMinutes("9:05")).toBe(545);
    expect(timeToMinutes(null)).toBeNull();
    expect(timeToMinutes("25:00")).toBeNull();
    expect(timeToMinutes("soon")).toBeNull();
  });
  it("formats minutes", () => {
    expect(minutesToTime(570)).toBe("09:30");
    expect(minutesToTime(0)).toBe("00:00");
  });
});

describe("layoutTimeline", () => {
  it("skips untimed tasks and sorts by start", () => {
    const blocks = layoutTimeline([task("b", "14:00", 60), task("a", "09:00"), task("c", null)]);
    expect(blocks.map((b) => b.id)).toEqual(["a", "b"]);
    expect(blocks[0]).toMatchObject({ start: 540, end: 540 + DEFAULT_BLOCK_MIN, guessed: true, lane: 0, lanes: 1 });
    expect(blocks[1]).toMatchObject({ start: 840, end: 900, guessed: false });
  });
  it("puts overlapping tasks side by side", () => {
    const blocks = layoutTimeline([task("a", "09:00", 60), task("b", "09:30", 60), task("c", "10:00", 30), task("d", "12:00", 30)]);
    const byId = Object.fromEntries(blocks.map((b) => [b.id, b]));
    expect(byId.a).toMatchObject({ lane: 0, lanes: 2 });
    expect(byId.b).toMatchObject({ lane: 1, lanes: 2 });
    expect(byId.c).toMatchObject({ lane: 0, lanes: 2 }); // a ended at 10:00, its lane is free again
    expect(byId.d).toMatchObject({ lane: 0, lanes: 1 });
  });
  it("clamps blocks at midnight", () => {
    expect(layoutTimeline([task("a", "23:30", 90)])[0]!.end).toBe(24 * 60);
  });
});

describe("visibleRange", () => {
  it("covers all blocks on whole hours", () => {
    expect(visibleRange([{ start: 540, end: 570 }, { start: 840, end: 900 }])).toEqual({ from: 540, to: 900 });
  });
  it("gives a lone task some air", () => {
    expect(visibleRange([{ start: 600, end: 630 }])).toEqual({ from: 540, to: 720 });
  });
  it("stays within the day", () => {
    expect(visibleRange([{ start: 0, end: 30 }])).toEqual({ from: 0, to: 180 });
    expect(visibleRange([{ start: 1410, end: 1440 }])).toEqual({ from: 1260, to: 1440 });
  });
  it("returns null without blocks", () => {
    expect(visibleRange([])).toBeNull();
  });
});
