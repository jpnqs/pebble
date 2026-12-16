import { describe, expect, it } from "vitest";
import { asksStillWanted, daysUntouched, STALE_DAYS } from "./stale";

const today = "2026-12-16";
const task = (updatedAt: string, fields: Partial<{ list: "someday" | "active" | "inbox"; status: "open" | "done" | "cancelled" }> = {}) => ({
  list: "someday" as const,
  status: "open" as const,
  updatedAt: new Date(updatedAt),
  ...fields,
});

describe("daysUntouched", () => {
  it("counts calendar days and never goes negative", () => {
    expect(daysUntouched(new Date("2026-12-14T12:00:00"), today)).toBe(2);
    expect(daysUntouched("2026-12-20T12:00:00", today)).toBe(0);
  });
});

describe("asksStillWanted", () => {
  it(`asks after ${STALE_DAYS} days in Someday`, () => {
    expect(asksStillWanted(task("2026-10-17T12:00:00"), today)).toBe(true);
    expect(asksStillWanted(task("2026-10-18T12:00:00"), today)).toBe(false);
  });

  it("only asks about open Someday tasks", () => {
    expect(asksStillWanted(task("2026-01-01T12:00:00", { list: "active" }), today)).toBe(false);
    expect(asksStillWanted(task("2026-01-01T12:00:00", { status: "cancelled" }), today)).toBe(false);
  });
});
