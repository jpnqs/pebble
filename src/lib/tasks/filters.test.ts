import { describe, expect, it } from "vitest";
import {
  activeFilterKeys,
  clearAllFilters,
  clearFilter,
  completedRange,
  dueRangeSpec,
  EMPTY_FILTERS,
  estimateRange,
  filtersToQuery,
  parseCompleted,
  parseFilters,
  pruneUnknownIds,
  serializeFilters,
  stillMatches,
  toggleValue,
  whenRangeSpec,
  type TaskFilters,
} from "./filters";

const P1 = "0b5c7c1e-6f7a-4f39-9a51-1f1c2d3e4f50";
const P2 = "9f1a2b3c-0000-4000-8000-123456789abc";

describe("parseFilters", () => {
  it("returns the empty filters for an empty query", () => {
    expect(parseFilters(new URLSearchParams())).toEqual(EMPTY_FILTERS);
    expect(parseFilters({})).toEqual(EMPTY_FILTERS);
  });

  it("reads every key", () => {
    const f = parseFilters(
      new URLSearchParams(
        `q=gateway memo&status=done,open&list=active&when=today,overdue&due=none&focus=today&prio=3,2` +
          `&est=short&project=${P1},none&person=${P2}&role=waiting_on&meeting=${P2}&tag=${P1}&repeat=yes&done=thisWeek&sort=due`,
      ),
    );
    expect(f).toEqual<TaskFilters>({
      q: "gateway memo",
      status: ["open", "done"],
      list: ["active"],
      when: ["overdue", "today"],
      due: ["none"],
      focus: "today",
      priority: [3, 2],
      estimate: ["short"],
      project: [P1, "none"],
      person: [P2],
      role: "waiting_on",
      meeting: [P2],
      tag: [P1],
      repeat: "yes",
      completed: "thisWeek",
      sort: "due",
    });
  });

  it("accepts Next's searchParams object, including repeated keys", () => {
    expect(parseFilters({ status: ["open", "done"], prio: "1", q: undefined })).toMatchObject({
      status: ["open", "done"],
      priority: [1],
      q: "",
    });
  });

  it("ignores invalid values instead of failing", () => {
    const f = parseFilters(
      new URLSearchParams("status=open,nope&prio=7,a,2&focus=always&sort=random&role=boss&project=<script>&meeting=<b>,ok-id,a b&done=lastYear"),
    );
    expect(f.status).toEqual(["open"]);
    expect(f.priority).toEqual([2]);
    expect(f.focus).toBeNull();
    expect(f.sort).toBe("updated");
    expect(f.role).toBeNull();
    expect(f.project).toEqual([]);
    expect(f.meeting).toEqual(["ok-id"]);
    expect(f.completed).toBeNull();
  });

  it("dedupes values and keeps a canonical order", () => {
    expect(parseFilters(new URLSearchParams("when=none,today,none,overdue")).when).toEqual(["overdue", "today", "none"]);
  });

  it("collapses whitespace in the search and caps its length", () => {
    expect(parseFilters(new URLSearchParams("q=  a   b  ")).q).toBe("a b");
    expect(parseFilters(new URLSearchParams(`q=${"x".repeat(300)}`)).q).toHaveLength(100);
  });
});

describe("parseCompleted", () => {
  it("accepts presets and day ranges", () => {
    expect(parseCompleted("last30")).toBe("last30");
    expect(parseCompleted("2026-12-01..2026-12-14")).toBe("2026-12-01..2026-12-14");
    expect(parseCompleted("2026-12-01..")).toBe("2026-12-01..");
    expect(parseCompleted("..2026-12-14")).toBe("..2026-12-14");
  });

  it("swaps a reversed range and rejects broken ones", () => {
    expect(parseCompleted("2026-12-14..2026-12-01")).toBe("2026-12-01..2026-12-14");
    expect(parseCompleted("..")).toBeNull();
    expect(parseCompleted("2026-02-30..")).toBeNull();
    expect(parseCompleted("2026-12-01")).toBeNull();
  });
});

describe("serializeFilters", () => {
  it("leaves out defaults", () => {
    expect(serializeFilters(EMPTY_FILTERS).toString()).toBe("");
    expect(filtersToQuery(EMPTY_FILTERS)).toBe("");
  });

  it("round-trips through parseFilters", () => {
    const f: TaskFilters = {
      ...EMPTY_FILTERS,
      q: "notes & stuff",
      status: ["done"],
      priority: [3, 0],
      project: [P1, "none"],
      completed: "2026-12-01..",
      sort: "completed",
    };
    expect(parseFilters(serializeFilters(f))).toEqual(f);
  });

  it("keeps commas readable and encodes the rest", () => {
    expect(filtersToQuery({ ...EMPTY_FILTERS, q: "a,b & c", status: ["open", "done"] })).toBe(
      "?q=a,b+%26+c&status=open,done",
    );
    expect(parseFilters(new URLSearchParams("q=a,b+%26+c&status=open,done"))).toMatchObject({
      q: "a,b & c",
      status: ["open", "done"],
    });
  });

  it("uses short parameter names", () => {
    expect(filtersToQuery({ ...EMPTY_FILTERS, priority: [3], estimate: ["long"], completed: "today" })).toBe(
      "?prio=3&est=long&done=today",
    );
  });
});

describe("filter helpers", () => {
  it("lists active keys and clears them", () => {
    const f: TaskFilters = { ...EMPTY_FILTERS, q: "x", status: ["open"], focus: "any", sort: "title" };
    expect(activeFilterKeys(f)).toEqual(["q", "status", "focus"]);
    expect(clearFilter(f, "status").status).toEqual([]);
    expect(clearAllFilters(f)).toEqual({ ...EMPTY_FILTERS, sort: "title" });
  });

  it("toggles values in canonical order", () => {
    let f = toggleValue(EMPTY_FILTERS, "status", "done");
    f = toggleValue(f, "status", "open");
    expect(f.status).toEqual(["open", "done"]);
    expect(toggleValue(f, "status", "done").status).toEqual(["open"]);
    expect(toggleValue(EMPTY_FILTERS, "person", P2).person).toEqual([P2]);
  });
});

describe("date ranges", () => {
  // Monday-based weeks; 2026-12-16 is a Wednesday.
  const today = "2026-12-16";

  it("maps scheduled ranges to days and weeks", () => {
    expect(whenRangeSpec("overdue", today, 1)).toEqual({ days: { to: "2026-12-15" }, openOnly: true });
    expect(whenRangeSpec("tomorrow", today, 1)).toEqual({ days: { from: "2026-12-17", to: "2026-12-17" } });
    expect(whenRangeSpec("thisWeek", today, 1)).toEqual({
      days: { from: "2026-12-14", to: "2026-12-20" },
      weeks: { from: "2026-12-14", to: "2026-12-14" },
    });
    expect(whenRangeSpec("nextWeek", today, 1).days).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(whenRangeSpec("later", today, 1)).toEqual({ days: { from: "2026-12-28" }, weeks: { from: "2026-12-28" } });
    expect(whenRangeSpec("none", today, 1)).toEqual({ none: true });
  });

  it("respects a Sunday week start", () => {
    expect(whenRangeSpec("thisWeek", today, 0).days).toEqual({ from: "2026-12-13", to: "2026-12-19" });
  });

  it("due ranges never match weeks", () => {
    expect(dueRangeSpec("thisWeek", today, 1)).toEqual({ days: { from: "2026-12-14", to: "2026-12-20" } });
  });

  it("maps estimate buckets", () => {
    expect(estimateRange("none")).toBe("none");
    expect(estimateRange("short")).toEqual({ max: 15 });
    expect(estimateRange("medium")).toEqual({ min: 16, max: 60 });
    expect(estimateRange("long")).toEqual({ min: 61 });
  });

  it("resolves completed presets and custom ranges", () => {
    expect(completedRange("today", today, 1)).toEqual({ from: today, to: today });
    expect(completedRange("yesterday", today, 1)).toEqual({ from: "2026-12-15", to: "2026-12-15" });
    expect(completedRange("thisWeek", today, 1)).toEqual({ from: "2026-12-14", to: today });
    expect(completedRange("lastWeek", today, 1)).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(completedRange("last7", today, 1)).toEqual({ from: "2026-12-10", to: today });
    expect(completedRange("last30", today, 1)).toEqual({ from: "2026-11-17", to: today });
    expect(completedRange("thisMonth", today, 1)).toEqual({ from: "2026-12-01", to: today });
    expect(completedRange("..2026-11-30", today, 1)).toEqual({ to: "2026-11-30" });
    expect(completedRange("nonsense", today, 1)).toBeNull();
    expect(completedRange(null, today, 1)).toBeNull();
  });
});

describe("pruneUnknownIds", () => {
  it("keeps known ids and 'no project', drops the rest", () => {
    const f: TaskFilters = { ...EMPTY_FILTERS, project: [P1, P2, "none"], person: [P1, P2], tag: [P2], meeting: [P1, P2] };
    expect(pruneUnknownIds(f, { projects: [{ id: P1 }], people: [{ id: P2 }], meetings: [{ id: P1 }], tags: [] })).toEqual({
      ...f,
      project: [P1, "none"],
      person: [P2],
      meeting: [P1],
      tag: [],
    });
  });
});

describe("stillMatches", () => {
  it("checks status and place only", () => {
    const task = { status: "done" as const, list: "active" as const };
    expect(stillMatches(task, EMPTY_FILTERS)).toBe(true);
    expect(stillMatches(task, { ...EMPTY_FILTERS, status: ["open"] })).toBe(false);
    expect(stillMatches(task, { ...EMPTY_FILTERS, status: ["open", "done"], list: ["active"] })).toBe(true);
    expect(stillMatches(task, { ...EMPTY_FILTERS, list: ["inbox"] })).toBe(false);
    expect(stillMatches(task, { ...EMPTY_FILTERS, priority: [3] })).toBe(true);
  });
});
