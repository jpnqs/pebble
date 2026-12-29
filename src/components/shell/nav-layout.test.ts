import { describe, expect, it } from "vitest";
import {
  DEFAULT_NAV_LAYOUT,
  isDefaultNavLayout,
  MAX_TABS,
  moreKeys,
  moveNavSlot,
  moveNavVisible,
  moveNavSlotTo,
  NAV_DIVIDER,
  normalizeNavLayout,
  sidebarGroups,
  toggleNavHidden,
  toggleNavTab,
} from "./nav-layout";

describe("normalizeNavLayout", () => {
  it("falls back to the default for empty or broken values", () => {
    expect(normalizeNavLayout({})).toEqual(DEFAULT_NAV_LAYOUT);
    expect(normalizeNavLayout(null)).toEqual(DEFAULT_NAV_LAYOUT);
    expect(normalizeNavLayout({ order: "nope", hidden: 3 })).toEqual(DEFAULT_NAV_LAYOUT);
  });

  it("matches today's sidebar and tab bar by default", () => {
    expect(sidebarGroups(DEFAULT_NAV_LAYOUT)).toEqual([
      ["inbox", "today", "week", "projects", "someday"],
      ["all", "routines", "waiting", "people", "meetings"],
    ]);
    expect(DEFAULT_NAV_LAYOUT.tabs).toEqual(["inbox", "today", "week", "projects"]);
    expect(moreKeys(DEFAULT_NAV_LAYOUT)).toEqual(["someday", "all", "routines", "waiting", "people", "meetings"]);
  });

  it("drops unknown and duplicate entries and keeps one divider", () => {
    const layout = normalizeNavLayout({ order: ["today", "bogus", "today", NAV_DIVIDER, NAV_DIVIDER, "inbox"] });
    expect(layout.order.filter((s) => s === NAV_DIVIDER)).toHaveLength(1);
    expect(layout.order.filter((s) => s === "today")).toHaveLength(1);
    expect(layout.order).not.toContain("bogus");
  });

  it("adds places missing from a stored order to their default group", () => {
    const layout = normalizeNavLayout({ order: ["today", NAV_DIVIDER, "people"] });
    const [first, second] = sidebarGroups(layout);
    expect(first?.[0]).toBe("today");
    expect(first).toContain("inbox");
    expect(second?.[0]).toBe("people");
    expect(second).toContain("meetings");
    expect(layout.order).toHaveLength(DEFAULT_NAV_LAYOUT.order.length);
  });

  it("keeps hidden places out of the tabs and caps the tabs", () => {
    const layout = normalizeNavLayout({ hidden: ["inbox"], tabs: ["inbox", "today", "week", "projects", "someday", "people"] });
    expect(layout.tabs).not.toContain("inbox");
    expect(layout.tabs).toHaveLength(MAX_TABS);
  });

  it("orders tabs like the sidebar", () => {
    const layout = normalizeNavLayout({ tabs: ["people", "today"] });
    expect(layout.tabs).toEqual(["today", "people"]);
  });

  it("allows an empty tab bar", () => {
    expect(normalizeNavLayout({ tabs: [] }).tabs).toEqual([]);
  });
});

describe("editing", () => {
  it("moves a place and stops at the ends", () => {
    const down = moveNavSlot(DEFAULT_NAV_LAYOUT, "inbox", 1);
    expect(down.order.slice(0, 2)).toEqual(["today", "inbox"]);
    expect(moveNavSlot(DEFAULT_NAV_LAYOUT, "inbox", -1)).toBe(DEFAULT_NAV_LAYOUT);
    expect(moveNavSlot(DEFAULT_NAV_LAYOUT, "meetings", 1)).toBe(DEFAULT_NAV_LAYOUT);
  });

  it("drops a place at a position", () => {
    const layout = moveNavSlotTo(DEFAULT_NAV_LAYOUT, "meetings", 0);
    expect(layout.order[0]).toBe("meetings");
    expect(sidebarGroups(layout)[0]?.[0]).toBe("meetings");
    expect(moveNavSlotTo(DEFAULT_NAV_LAYOUT, "inbox", 3).order.slice(0, 4)).toEqual(["today", "week", "projects", "inbox"]);
    expect(moveNavSlotTo(DEFAULT_NAV_LAYOUT, "inbox", 99).order.at(-1)).toBe("inbox");
    expect(moveNavSlotTo(DEFAULT_NAV_LAYOUT, "inbox", 0)).toBe(DEFAULT_NAV_LAYOUT);
  });

  it("moves the divider between the groups", () => {
    const layout = moveNavSlot(DEFAULT_NAV_LAYOUT, NAV_DIVIDER, -1);
    expect(sidebarGroups(layout)[1]?.[0]).toBe("someday");
  });

  it("follows a moved place in the tab order", () => {
    const layout = moveNavSlot(DEFAULT_NAV_LAYOUT, "today", -1);
    expect(layout.tabs.slice(0, 2)).toEqual(["today", "inbox"]);
  });

  it("hides a place everywhere and shows it again", () => {
    const hidden = toggleNavHidden(DEFAULT_NAV_LAYOUT, "inbox");
    expect(sidebarGroups(hidden).flat()).not.toContain("inbox");
    expect(hidden.tabs).not.toContain("inbox");
    expect(moreKeys(hidden)).not.toContain("inbox");
    expect(sidebarGroups(toggleNavHidden(hidden, "inbox")).flat()).toContain("inbox");
  });

  it("pins and unpins tabs, up to the limit", () => {
    expect(toggleNavTab(DEFAULT_NAV_LAYOUT, "people")).toBe(DEFAULT_NAV_LAYOUT);
    const fewer = toggleNavTab(DEFAULT_NAV_LAYOUT, "projects");
    expect(fewer.tabs).toEqual(["inbox", "today", "week"]);
    expect(moreKeys(fewer)[0]).toBe("projects");
    expect(toggleNavTab(fewer, "people").tabs).toEqual(["inbox", "today", "week", "people"]);
  });

  it("drops empty sidebar groups", () => {
    let layout = DEFAULT_NAV_LAYOUT;
    for (const key of ["all", "routines", "waiting", "people", "meetings"] as const) layout = toggleNavHidden(layout, key);
    expect(sidebarGroups(layout)).toHaveLength(1);
  });

  it("moves a place past hidden ones and across the line, as it looks on screen", () => {
    const layout = normalizeNavLayout({ order: ["inbox", "today", "week", "divider", "people"], hidden: ["today"] });
    expect(sidebarGroups(moveNavVisible(layout, "inbox", 1))[0]!.slice(0, 2)).toEqual(["week", "inbox"]);
    const crossed = moveNavVisible(layout, "people", -1);
    expect(sidebarGroups(crossed)[0]).toContain("people");
    expect(sidebarGroups(crossed)[1] ?? []).not.toContain("people");
  });

  it("returns the same layout when nothing would change on screen", () => {
    const layout = normalizeNavLayout(DEFAULT_NAV_LAYOUT);
    expect(moveNavVisible(layout, "inbox", -1)).toBe(layout);
    expect(moveNavVisible(layout, layout.order.at(-1) as "meetings", 1)).toBe(layout);
  });

  it("knows the default layout", () => {
    expect(isDefaultNavLayout(DEFAULT_NAV_LAYOUT)).toBe(true);
    expect(isDefaultNavLayout(moveNavSlot(DEFAULT_NAV_LAYOUT, "inbox", 1))).toBe(false);
  });
});
