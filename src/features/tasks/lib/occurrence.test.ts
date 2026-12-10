import { describe, expect, it } from "vitest";
import { RECURRENCE_PRESETS } from "@/lib/tasks/recurrence";
import {
  findExistingOccurrence,
  isUntouchedOccurrence,
  occurrenceCopy,
  planNextOccurrence,
  recurrencePresetOf,
} from "./occurrence";

const today = "2026-12-10"; // a Thursday

const recurring = (extra: Partial<Parameters<typeof planNextOccurrence>[0]> = {}) => ({
  id: "t1",
  recurrence: RECURRENCE_PRESETS.daily as string | null,
  recurrenceSourceId: null as string | null,
  scheduledDate: today as string | null,
  ...extra,
});

describe("planNextOccurrence", () => {
  it("returns null for tasks that don't repeat or have invalid rules", () => {
    expect(planNextOccurrence(recurring({ recurrence: null }), today)).toBeNull();
    expect(planNextOccurrence(recurring({ recurrence: "  " }), today)).toBeNull();
    expect(planNextOccurrence(recurring({ recurrence: "nonsense" }), today)).toBeNull();
  });

  it("schedules the next day for a daily task done today", () => {
    expect(planNextOccurrence(recurring(), today)).toEqual({ date: "2026-12-11", sourceId: "t1" });
  });

  it("anchors at today when the task has no scheduled day", () => {
    expect(planNextOccurrence(recurring({ scheduledDate: null }), today)?.date).toBe("2026-12-11");
  });

  it("keeps the weekday of a leftover and lands after today", () => {
    // weekly, scheduled Monday 2026-12-07, completed Thursday → next Monday
    expect(
      planNextOccurrence(recurring({ recurrence: RECURRENCE_PRESETS.weekly, scheduledDate: "2026-12-07" }), today)?.date,
    ).toBe("2026-12-14");
    // daily leftover from last week → tomorrow, not a backlog of missed days
    expect(planNextOccurrence(recurring({ scheduledDate: "2026-12-01" }), today)?.date).toBe("2026-12-11");
  });

  it("goes past a future scheduled day when completed early", () => {
    expect(
      planNextOccurrence(recurring({ recurrence: RECURRENCE_PRESETS.weekly, scheduledDate: "2026-12-11" }), today)?.date,
    ).toBe("2026-12-18");
  });

  it("keeps the series' source id across occurrences", () => {
    expect(planNextOccurrence(recurring({ id: "t3", recurrenceSourceId: "t1" }), today)?.sourceId).toBe("t1");
  });
});

const created = new Date("2026-12-10T08:00:00Z");
const occurrence = (extra: Partial<Parameters<typeof isUntouchedOccurrence>[0]> = {}) => ({
  id: "t2",
  title: "Water plants",
  status: "open" as "open" | "done" | "cancelled",
  scheduledDate: "2026-12-11" as string | null,
  recurrenceSourceId: "t1" as string | null,
  createdAt: created,
  updatedAt: created,
  ...extra,
});
const plan = { date: "2026-12-11", sourceId: "t1" };

describe("findExistingOccurrence (idempotency)", () => {
  it("finds an occurrence of the same series on the planned day", () => {
    const list = [occurrence({ id: "x", scheduledDate: "2026-12-12" }), occurrence()];
    expect(findExistingOccurrence(list, plan)?.id).toBe("t2");
  });

  it("ignores other series, other days and the completed task itself", () => {
    expect(findExistingOccurrence([occurrence({ recurrenceSourceId: "other" })], plan)).toBeUndefined();
    expect(findExistingOccurrence([occurrence({ scheduledDate: "2026-12-12" })], plan)).toBeUndefined();
    expect(findExistingOccurrence([occurrence()], plan, "t2")).toBeUndefined();
  });

  it("counts finished occurrences too (completing twice never duplicates)", () => {
    expect(findExistingOccurrence([occurrence({ status: "done" })], plan)?.id).toBe("t2");
  });
});

describe("isUntouchedOccurrence", () => {
  const original = { title: "Water plants" };

  it("accepts a freshly generated occurrence", () => {
    expect(isUntouchedOccurrence(occurrence(), original, plan)).toBe(true);
    expect(isUntouchedOccurrence(occurrence({ updatedAt: new Date(created.getTime() + 300) }), original, plan)).toBe(true);
  });

  it("keeps occurrences that were edited, moved, renamed or completed", () => {
    expect(isUntouchedOccurrence(occurrence({ updatedAt: new Date(created.getTime() + 60_000) }), original, plan)).toBe(
      false,
    );
    expect(isUntouchedOccurrence(occurrence({ scheduledDate: "2026-12-12" }), original, plan)).toBe(false);
    expect(isUntouchedOccurrence(occurrence({ title: "Water all plants" }), original, plan)).toBe(false);
    expect(isUntouchedOccurrence(occurrence({ status: "done" }), original, plan)).toBe(false);
  });

  it("accepts ISO strings for timestamps", () => {
    expect(
      isUntouchedOccurrence(occurrence({ createdAt: created.toISOString(), updatedAt: created.toISOString() }), original, plan),
    ).toBe(true);
  });
});

describe("occurrenceCopy", () => {
  it("copies the content fields only", () => {
    const copy = occurrenceCopy({
      title: "Standup notes",
      notes: "agenda",
      projectId: "p1",
      priority: 2,
      estimateMin: 15,
      recurrence: RECURRENCE_PRESETS.weekdays,
      scheduledTime: "09:30:00",
      focusDate: today,
      dueDate: today,
    });
    expect(copy).toEqual({
      title: "Standup notes",
      notes: "agenda",
      projectId: "p1",
      priority: 2,
      estimateMin: 15,
      recurrence: RECURRENCE_PRESETS.weekdays,
      scheduledTime: "09:30:00",
    });
  });
});

describe("recurrencePresetOf", () => {
  it("maps rules to presets, tolerating prefix, case and part order", () => {
    expect(recurrencePresetOf(null)).toBe("none");
    expect(recurrencePresetOf("")).toBe("none");
    expect(recurrencePresetOf("FREQ=DAILY")).toBe("daily");
    expect(recurrencePresetOf("RRULE:freq=weekly;byday=MO,TU,WE,TH,FR")).toBe("weekdays");
    expect(recurrencePresetOf("INTERVAL=2;FREQ=WEEKLY")).toBe("biweekly");
    expect(recurrencePresetOf("FREQ=WEEKLY;BYDAY=MO")).toBe("custom");
  });
});
