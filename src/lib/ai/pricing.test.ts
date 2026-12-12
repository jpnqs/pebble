import { describe, expect, it } from "vitest";
import { modelLabel } from "./models";
import { costOf, formatCost, priceOf, pricedAs } from "./pricing";

describe("costOf", () => {
  it("prices input, output and cache by the model that answered", () => {
    // Sonnet 5.5: $2 in, $10 out, $0.10 cache read, cache writes 1.25 × $2.
    const usage = { input: 1_000_000, output: 100_000, cacheRead: 1_000_000, cacheWrite: 1_000_000 };
    expect(costOf(usage, "claude-sonnet-5-5")).toBeCloseTo(2 + 1 + 0.1 + 2.5);
    // Without a listed cache price, reads cost a tenth of input.
    expect(costOf({ input: 0, output: 0, cacheRead: 1_000_000, cacheWrite: 0 }, "claude-opus-5")).toBeCloseTo(0.5);
  });

  it("matches dated ids and says nothing for unknown models", () => {
    expect(priceOf("claude-haiku-4-5-20251001")).toEqual(priceOf("claude-haiku-4-5"));
    expect(priceOf("anthropic.claude-sonnet-5-5-v1:0")).toEqual(priceOf("claude-sonnet-5-5"));
    expect(priceOf("claude-haiku-5-5@20261101")).toEqual(priceOf("claude-haiku-5-5"));
    expect(priceOf("Claude-Haiku-5-5-latest")).toEqual(priceOf("claude-haiku-5-5"));
    // The longest listed id wins: Opus 5.5, not Opus 5.
    expect(priceOf("claude-opus-5-5-preview")).toEqual(priceOf("claude-opus-5-5"));
    expect(costOf({ input: 10, output: 10, cacheRead: 0, cacheWrite: 0 }, "claude-future-9")).toBeNull();
    expect(costOf({ input: 10, output: 10, cacheRead: 0, cacheWrite: 0 }, undefined)).toBeNull();
  });
});

describe("models newer than the table", () => {
  it("are priced like the newest listed model of their line", () => {
    const usage = { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 };
    expect(pricedAs("claude-haiku-5-6", "haiku")).toEqual({ id: "claude-haiku-5-5", standIn: true });
    expect(costOf(usage, "claude-haiku-5-6", "haiku")).toBeCloseTo(0.1);
    // Without a line from the API, the id tells.
    expect(costOf(usage, "claude-sonnet-6")).toBeCloseTo(2);
    expect(pricedAs("claude-haiku-5-5")).toEqual({ id: "claude-haiku-5-5", standIn: false });
    expect(pricedAs("gpt-9")).toBeNull();
  });
});

describe("formatCost", () => {
  it("keeps tiny amounts readable", () => {
    expect(formatCost(0)).toBe("$0");
    expect(formatCost(0.000213)).toBe("$0.00021");
    expect(formatCost(0.0042)).toBe("$0.0042");
    expect(formatCost(0.03)).toBe("$0.03");
    expect(formatCost(0.125)).toBe("$0.125");
    expect(formatCost(1.2)).toBe("$1.20");
  });
});

describe("modelLabel", () => {
  it("names models without Claude", () => {
    expect(modelLabel("Claude Haiku 5.5")).toBe("Haiku 5.5");
    expect(modelLabel("claude-haiku-5-5")).toBe("Haiku 5.5");
    expect(modelLabel("claude-opus-4-1-20250805")).toBe("Opus 4.1");
    expect(modelLabel("claude-sonnet-5")).toBe("Sonnet 5");
    expect(modelLabel("anthropic.claude-sonnet-5-5-v1:0")).toBe("Sonnet 5.5");
  });
});

