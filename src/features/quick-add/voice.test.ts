import { describe, expect, it } from "vitest";
import { spokenToQuickAdd } from "./voice";

describe("spokenToQuickAdd", () => {
  it("keeps plain phrases and drops the trailing full stop", () => {
    expect(spokenToQuickAdd("Call Anna tomorrow.")).toBe("Call Anna tomorrow");
  });

  it("turns 'hashtag x' into a project token", () => {
    expect(spokenToQuickAdd("review spec hashtag platform")).toBe("review spec #platform");
  });

  it("maps spoken priorities", () => {
    expect(spokenToQuickAdd("fix login high priority")).toBe("fix login !high");
    expect(spokenToQuickAdd("water plants priority low tomorrow")).toBe("water plants !low tomorrow");
    expect(spokenToQuickAdd("send invoice urgent")).toBe("send invoice !high");
  });

  it("maps spoken estimates", () => {
    expect(spokenToQuickAdd("write ADR takes 30 minutes")).toBe("write ADR ~30m");
    expect(spokenToQuickAdd("review PRs estimate 2 hours friday")).toBe("review PRs ~2h friday");
  });

  it("marks waiting on a person", () => {
    expect(spokenToQuickAdd("contract draft waiting on Bob")).toBe("contract draft waiting on @Bob");
  });

  it("does not touch words that only contain the keywords", () => {
    expect(spokenToQuickAdd("hashing strategy for ids")).toBe("hashing strategy for ids");
  });
});
