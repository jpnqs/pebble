import { describe, expect, it } from "vitest";
import { escapeLike, searchPatterns } from "./query";

describe("palette search patterns", () => {
  it("needs at least two characters", () => {
    expect(searchPatterns("")).toEqual([]);
    expect(searchPatterns(" a ")).toEqual([]);
    expect(searchPatterns("ab")).toEqual(["%ab%"]);
  });

  it("makes one pattern per word, once each", () => {
    expect(searchPatterns("  Gateway   memo gateway ")).toEqual(["%gateway%", "%memo%"]);
  });

  it("treats LIKE wildcards literally", () => {
    expect(escapeLike("100%_done\\x")).toBe("100\\%\\_done\\\\x");
    expect(searchPatterns("50%")).toEqual(["%50\\%%"]);
  });

  it("caps the number of words", () => {
    expect(searchPatterns("a1 b2 c3 d4 e5 f6 g7")).toHaveLength(5);
  });
});
