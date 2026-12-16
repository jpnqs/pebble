import { describe, expect, it } from "vitest";
import { openedAfterGap, sinceDay, sinceStarter } from "./starter";

describe("openedAfterGap", () => {
  it("is a gap when the chat was last opened before today", () => {
    expect(openedAfterGap("2026-12-15", "2026-12-16")).toBe(true);
    expect(openedAfterGap("2026-12-01", "2026-12-16")).toBe(true);
  });

  it("isn't on the same day, the first time or with junk", () => {
    expect(openedAfterGap("2026-12-16", "2026-12-16")).toBe(false);
    expect(openedAfterGap(null, "2026-12-16")).toBe(false);
    expect(openedAfterGap("yesterday", "2026-12-16")).toBe(false);
  });
});

describe("sinceDay", () => {
  it("looks back to the last visit, two weeks at most", () => {
    expect(sinceDay("2026-12-14", "2026-12-16")).toBe("2026-12-14");
    expect(sinceDay("2026-10-01", "2026-12-16")).toBe("2026-12-02");
  });
});

describe("sinceStarter", () => {
  it("tells what there is", () => {
    expect(sinceStarter({ finishedYesterday: 4, cameBack: 2 })).toEqual({ key: "both", finished: 4, cameBack: 2 });
    expect(sinceStarter({ finishedYesterday: 1, cameBack: 0 })?.key).toBe("finished");
    expect(sinceStarter({ finishedYesterday: 0, cameBack: 3 })?.key).toBe("cameBack");
  });

  it("offers nothing when nothing happened", () => {
    expect(sinceStarter({ finishedYesterday: 0, cameBack: 0 })).toBeNull();
  });
});
