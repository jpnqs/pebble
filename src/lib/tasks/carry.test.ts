import { describe, expect, it } from "vitest";
import { CARRY_MAX, carryAfterMove, carryAfterStatus, isLeftover, offersSmaller } from "./carry";

const today = "2026-12-16";
const task = (fields: Partial<Parameters<typeof carryAfterMove>[0]> = {}) => ({
  status: "open" as const,
  list: "active" as const,
  scheduledDate: "2026-12-14" as string | null,
  scheduledWeek: null as string | null,
  carryCount: 0,
  ...fields,
});
const day = (date: string) => ({ list: "active" as const, scheduledDate: date, scheduledWeek: null });

describe("isLeftover", () => {
  it("is an open, active task planned before today", () => {
    expect(isLeftover(task(), today)).toBe(true);
    expect(isLeftover(task({ scheduledDate: today }), today)).toBe(false);
    expect(isLeftover(task({ status: "done" }), today)).toBe(false);
    expect(isLeftover(task({ list: "someday", scheduledDate: null }), today)).toBe(false);
  });
});

describe("carryAfterMove", () => {
  it("counts a leftover moved anywhere else", () => {
    expect(carryAfterMove(task(), day(today), today)).toBe(1);
    expect(carryAfterMove(task({ carryCount: 1 }), day("2026-12-18"), today)).toBe(2);
    expect(carryAfterMove(task(), { list: "active", scheduledDate: null, scheduledWeek: "2026-12-21" }, today)).toBe(1);
    expect(carryAfterMove(task(), { list: "someday", scheduledDate: null, scheduledWeek: null }, today)).toBe(1);
  });

  it("doesn't count staying put or moving a task that isn't left over", () => {
    expect(carryAfterMove(task({ carryCount: 1 }), day("2026-12-14"), today)).toBe(1);
    expect(carryAfterMove(task({ scheduledDate: today, carryCount: 1 }), day("2026-12-17"), today)).toBe(1);
    expect(carryAfterMove(task({ status: "done", carryCount: 1 }), day(today), today)).toBe(1);
  });

  it("starts fresh when a task comes out of Someday or the Inbox", () => {
    const parked = task({ list: "someday", scheduledDate: null, carryCount: 3 });
    expect(carryAfterMove(parked, day(today), today)).toBe(0);
    expect(carryAfterMove({ ...parked, list: "inbox" }, day(today), today)).toBe(0);
    expect(carryAfterMove(parked, { list: "inbox", scheduledDate: null, scheduledWeek: null }, today)).toBe(3);
  });

  it("stops at the cap", () => {
    expect(carryAfterMove(task({ carryCount: CARRY_MAX }), day(today), today)).toBe(CARRY_MAX);
  });
});

describe("carryAfterStatus", () => {
  it("resets when done and keeps otherwise", () => {
    expect(carryAfterStatus({ carryCount: 3 }, "done")).toBe(0);
    expect(carryAfterStatus({ carryCount: 3 }, "open")).toBe(3);
    expect(carryAfterStatus({ carryCount: 3 }, "cancelled")).toBe(3);
  });
});

describe("offersSmaller", () => {
  it("shows for a leftover carried twice without steps", () => {
    expect(offersSmaller({ ...task({ carryCount: 2 }), subtaskCount: 0 }, today)).toBe(true);
    expect(offersSmaller({ ...task({ carryCount: 1 }), subtaskCount: 0 }, today)).toBe(false);
    expect(offersSmaller({ ...task({ carryCount: 2 }), subtaskCount: 2 }, today)).toBe(false);
    expect(offersSmaller({ ...task({ carryCount: 2, scheduledDate: today }), subtaskCount: 0 }, today)).toBe(false);
  });
});
