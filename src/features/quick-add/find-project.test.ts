import { describe, expect, it } from "vitest";
import { findProject } from "./build-input";

const projects = [
  { id: "1", name: "Payments platform" },
  { id: "2", name: "API gateway" },
  { id: "3", name: "Team onboarding" },
];

describe("findProject", () => {
  it("matches exact names case-insensitively", () => {
    expect(findProject(projects, "api gateway")?.id).toBe("2");
  });
  it("matches a name prefix", () => {
    expect(findProject(projects, "payments")?.id).toBe("1");
  });
  it("matches the start of a later word", () => {
    expect(findProject(projects, "gateway")?.id).toBe("2");
    expect(findProject(projects, "onboard")?.id).toBe("3");
  });
  it("ignores separators", () => {
    expect(findProject(projects, "payments-platform")?.id).toBe("1");
  });
  it("returns undefined for no match", () => {
    expect(findProject(projects, "observability")).toBeUndefined();
    expect(findProject(projects, "")).toBeUndefined();
  });
});
