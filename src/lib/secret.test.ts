import { describe, expect, it } from "vitest";
import { openSecret, sealSecret } from "./secret";

const APP = "a".repeat(40);

describe("sealSecret / openSecret", () => {
  it("round-trips and never stores the plain text", () => {
    const sealed = sealSecret("sk-ant-example-1234", APP);
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("sk-ant");
    expect(openSecret(sealed, APP)).toBe("sk-ant-example-1234");
  });

  it("uses a fresh IV each time", () => {
    expect(sealSecret("same", APP)).not.toBe(sealSecret("same", APP));
  });

  it("rejects another app secret, tampering and junk", () => {
    const sealed = sealSecret("secret", APP);
    expect(openSecret(sealed, "b".repeat(40))).toBeNull();
    const [v, iv, tag, data] = sealed.split(".");
    const flipped = Buffer.from(data!, "base64url");
    flipped[0]! ^= 1;
    expect(openSecret([v, iv, tag, flipped.toString("base64url")].join("."), APP)).toBeNull();
    expect(openSecret("nonsense", APP)).toBeNull();
  });
});
