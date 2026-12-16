import { describe, expect, it } from "vitest";
import { linkStartedAt } from "./links";

const now = new Date("2026-12-16T10:00:00Z");
const earlier = new Date("2026-12-01T09:00:00Z");

describe("linkStartedAt", () => {
  it("keeps the time of a link that stays with the same role", () => {
    expect(linkStartedAt({ role: "waiting_on", createdAt: earlier }, "waiting_on", now)).toBe(earlier);
    expect(linkStartedAt({ role: "related", createdAt: earlier }, "related", now)).toBe(earlier);
  });

  it("restarts when a related person becomes waiting on", () => {
    expect(linkStartedAt({ role: "related", createdAt: earlier }, "waiting_on", now)).toBe(now);
  });

  it("keeps the time when waiting on goes back to related", () => {
    expect(linkStartedAt({ role: "waiting_on", createdAt: earlier }, "related", now)).toBe(earlier);
  });

  it("starts new links now, or at a restored time from the past", () => {
    expect(linkStartedAt(undefined, "waiting_on", now)).toBe(now);
    expect(linkStartedAt(undefined, "waiting_on", now, earlier)).toBe(earlier);
    expect(linkStartedAt(undefined, "related", now, new Date("2027-01-01T00:00:00Z"))).toBe(now);
  });

  it("ignores a restored time for a link that still exists", () => {
    expect(linkStartedAt({ role: "waiting_on", createdAt: earlier }, "waiting_on", now, now)).toBe(earlier);
  });
});
