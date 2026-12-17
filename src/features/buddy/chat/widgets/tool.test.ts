import { describe, expect, it } from "vitest";
import { canShowAnother, MAX_WIDGETS, parseShowInput } from "./tool";

describe("parseShowInput", () => {
  it("maps widget to kind and keeps the options", () => {
    expect(parseShowInput({ widget: "tasks", view: "overdue", project: "Home" })).toEqual({
      ok: true,
      spec: { kind: "tasks", view: "overdue", project: "Home" },
    });
    expect(parseShowInput({ widget: "week_load", week: "next" })).toEqual({ ok: true, spec: { kind: "week_load", week: "next" } });
  });
  it("falls back for odd optional values", () => {
    expect(parseShowInput({ widget: "done", days: 12 })).toEqual({ ok: true, spec: { kind: "done", days: 7 } });
  });
  it("rejects unknown widgets and non-objects", () => {
    expect(parseShowInput({ widget: "pie" }).ok).toBe(false);
    expect(parseShowInput(null).ok).toBe(false);
    expect(parseShowInput({}).ok).toBe(false);
  });
});

describe("canShowAnother", () => {
  it("allows two per reply", () => {
    expect(MAX_WIDGETS).toBe(2);
    expect(canShowAnother(0)).toBe(true);
    expect(canShowAnother(1)).toBe(true);
    expect(canShowAnother(2)).toBe(false);
  });
});
