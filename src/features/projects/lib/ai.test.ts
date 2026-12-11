import { describe, expect, it } from "vitest";
import { projectPrompt, toDecisionSuggestions } from "./ai";

describe("toDecisionSuggestions", () => {
  it("trims and drops empty, duplicate and already logged decisions", () => {
    const d = (title: string) => ({ title, context: " why ", decision: " this ", status: "proposed" as const });
    expect(toDecisionSuggestions([d(" Use outbox "), d("use outbox"), d(" "), d("Keep Kafka")], ["keep kafka"])).toEqual([
      { title: "Use outbox", context: "why", decision: "this", status: "proposed" },
    ]);
  });
});

describe("projectPrompt", () => {
  it("lists logged decisions so Claude skips them", () => {
    expect(projectPrompt({ name: "Payments", notes: "n", logged: ["Use outbox"] })).toContain("- Use outbox");
    expect(projectPrompt({ name: "Payments", notes: "n", logged: [] })).toContain("(none)");
  });
});
