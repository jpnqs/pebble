import { describe, expect, it } from "vitest";
import { modelLines, resolveModel, supportsFallbacks, type AiModelInfo } from "./models";

const m = (id: string, line: string | null, createdAt: string, deprecated = false): AiModelInfo => ({
  id,
  name: id,
  line,
  createdAt,
  deprecated,
});
const models = [
  m("h-old", "haiku", "2025-10-01"),
  m("h-new", "haiku", "2026-11-01"),
  m("s-1", "sonnet", "2026-01-01"),
  m("s-2", "sonnet", "2026-06-01", true),
  m("o-1", "opus", "2026-05-01"),
];

describe("resolveModel", () => {
  it("picks the newest model of a line", () => {
    expect(resolveModel("newest:haiku", models)?.id).toBe("h-new");
  });
  it("prefers models that aren't being retired", () => {
    expect(resolveModel("newest:sonnet", models)?.id).toBe("s-1");
  });
  it("keeps an exact choice while it's offered, and gives up once it isn't", () => {
    expect(resolveModel("h-old", models)?.id).toBe("h-old");
    expect(resolveModel("gone-1", models)).toBeNull();
    expect(resolveModel("newest:fable", models)).toBeNull();
  });
});

describe("modelLines", () => {
  it("orders known lines cheapest first", () => {
    expect(modelLines([models[4]!, models[0]!, models[2]!])).toEqual(["haiku", "sonnet", "opus"]);
  });
});

describe("supportsFallbacks", () => {
  it("is off for Haiku and unknown lines", () => {
    expect(supportsFallbacks("haiku")).toBe(false);
    expect(supportsFallbacks(null)).toBe(false);
    expect(supportsFallbacks("opus")).toBe(true);
  });
});
