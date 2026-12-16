import { describe, expect, it } from "vitest";
import {
  addView,
  canonicalQuery,
  MAX_SAVED_VIEWS,
  normalizeSavedViews,
  removeView,
  renameView,
  restoreView,
  savedViewHref,
  viewForQuery,
} from "./saved-views";

describe("canonicalQuery", () => {
  it("drops unknown keys and invalid values", () => {
    expect(canonicalQuery("?status=open&bogus=1&prio=9")).toBe("status=open");
    expect(canonicalQuery("")).toBe("");
  });
});

describe("normalizeSavedViews", () => {
  it("keeps valid views with clean names and canonical queries", () => {
    expect(normalizeSavedViews([{ id: "a1", name: "  Waiting   on Ana ", query: "status=open&x=1" }])).toEqual([
      { id: "a1", name: "Waiting on Ana", query: "status=open" },
    ]);
  });

  it("drops junk, duplicates and blank names", () => {
    expect(normalizeSavedViews(null)).toEqual([]);
    expect(normalizeSavedViews({})).toEqual([]);
    expect(
      normalizeSavedViews([
        1,
        { id: "a", name: "A", query: "" },
        { id: "a", name: "Again", query: "" },
        { id: "b", name: "   ", query: "" },
        { id: "bad id!", name: "C", query: "" },
        { id: "d", name: "D", query: 3 },
      ]),
    ).toEqual([{ id: "a", name: "A", query: "" }]);
  });

  it("keeps at most the maximum", () => {
    const many = Array.from({ length: MAX_SAVED_VIEWS + 5 }, (_, i) => ({ id: `v${i}`, name: `V${i}`, query: "" }));
    expect(normalizeSavedViews(many)).toHaveLength(MAX_SAVED_VIEWS);
  });
});

describe("editing", () => {
  const views = [
    { id: "a", name: "A", query: "status=open" },
    { id: "b", name: "B", query: "when=today" },
    { id: "c", name: "C", query: "prio=3" },
  ];

  it("links to /tasks with the query", () => {
    expect(savedViewHref({ query: "status=open%2Cdone" })).toBe("/tasks?status=open,done");
    expect(savedViewHref({ query: "" })).toBe("/tasks");
  });

  it("finds the view for a query", () => {
    expect(viewForQuery(views, "?when=today")?.id).toBe("b");
    expect(viewForQuery(views, "when=tomorrow")).toBeNull();
  });

  it("adds, renames and removes", () => {
    expect(addView(views, { id: "d", name: "D", query: "" }).map((v) => v.id)).toEqual(["a", "b", "c", "d"]);
    expect(renameView(views, "b", " Today ")[1]!.name).toBe("Today");
    expect(renameView(views, "b", "  ")[1]!.name).toBe("B");
    expect(removeView(views, "b").map((v) => v.id)).toEqual(["a", "c"]);
  });

  it("restores a removed view at its old place", () => {
    const removed = removeView(views, "b");
    expect(restoreView(removed, views[1]!, 1).map((v) => v.id)).toEqual(["a", "b", "c"]);
    expect(restoreView(removed, views[1]!, 99).map((v) => v.id)).toEqual(["a", "c", "b"]);
  });
});
