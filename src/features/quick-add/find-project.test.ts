import { describe, expect, it } from "vitest";
import { findProject, phaseSuggestions, resolveProjectToken } from "./build-input";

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

describe("resolveProjectToken", () => {
  const ps = [
    { id: "w", name: "Website" },
    { id: "q", name: "Q1 Launch: Beta" },
    { id: "a", name: "API gateway" },
    { id: "d", name: "Website design" },
  ];
  const phases = [
    { id: "w1", projectId: "w", name: "Discovery" },
    { id: "w2", projectId: "w", name: "Design" },
    { id: "w3", projectId: "w", name: "Go live" },
    { id: "q1", projectId: "q", name: "Build" },
    { id: "a1", projectId: "a", name: "Rollout" },
  ];
  const r = (t: string) => {
    const m = resolveProjectToken(ps, phases, t);
    return [m.project?.id, m.phase?.id];
  };
  it("keeps a whole project name a project", () => {
    expect(r("api-gateway")).toEqual(["a", undefined]);
    expect(r("website-design")).toEqual(["d", undefined]); // a project named exactly that wins
  });
  it("splits project-phase", () => {
    expect(r("website-discovery")).toEqual(["w", "w1"]);
    expect(r("website-go-live")).toEqual(["w", "w3"]);
    expect(r("api-gateway-rollout")).toEqual(["a", "a1"]);
    expect(r("Website-disc")).toEqual(["w", "w1"]);
  });
  it("handles quoted names", () => {
    expect(r("Q1 Launch: Beta-Build")).toEqual(["q", "q1"]);
  });
  it("only uses phases of that project", () => {
    expect(r("website-build")).toEqual([undefined, undefined]);
  });
  it("falls back to project matching", () => {
    expect(r("gateway")).toEqual(["a", undefined]);
  });
});

describe("phaseSuggestions", () => {
  const ps = [{ id: "w", name: "Website" }, { id: "x", name: "Other" }];
  const phases = [
    { id: "w1", projectId: "w", name: "Discovery" },
    { id: "w2", projectId: "w", name: "Design" },
    { id: "x1", projectId: "x", name: "Draft" },
  ];
  const s = (q: string) => phaseSuggestions(ps, phases, q).map((x) => x.phase.id);
  it("lists a project's phases after its name", () => {
    expect(s("website")).toEqual(["w1", "w2"]);
    expect(s("Website-")).toEqual(["w1", "w2"]);
  });
  it("filters by the rest", () => {
    expect(s("website-des")).toEqual(["w2"]);
    expect(s("website-sign")).toEqual(["w2"]);
  });
  it("offers phases of projects whose name starts with the query", () => {
    expect(s("web")).toEqual(["w1", "w2"]);
    expect(s("")).toEqual([]);
    expect(s("zzz")).toEqual([]);
  });
});
