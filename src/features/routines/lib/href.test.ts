import { describe, expect, it } from "vitest";
import { runHref } from "./href";

describe("runHref", () => {
  it("remembers a section the runner can return to", () => {
    expect(runHref("breathe", "/week")).toBe("/routines/run/breathe?from=week");
    expect(runHref("morning", "/today")).toBe("/routines/run/morning?from=today");
    expect(runHref("inbox", "/inbox/")).toBe("/routines/run/inbox?from=inbox");
  });

  it("leaves it out anywhere else (the runner then returns to Today)", () => {
    expect(runHref("breathe", "/projects/abc")).toBe("/routines/run/breathe");
    expect(runHref("breathe", "/")).toBe("/routines/run/breathe");
    expect(runHref("breathe", null)).toBe("/routines/run/breathe");
    expect(runHref("breathe")).toBe("/routines/run/breathe");
  });
});
