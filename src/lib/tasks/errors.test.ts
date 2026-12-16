import { describe, expect, it } from "vitest";
import { z } from "zod";
import { asTaskErrorCode, TaskActionError, taskErrorCode } from "./errors";

describe("taskErrorCode", () => {
  it("keeps the code of a TaskActionError", () => {
    expect(taskErrorCode(new TaskActionError("not_found", "Task not found"))).toBe("not_found");
  });

  it("reads a code from a plain error's message, but never other text", () => {
    expect(taskErrorCode(new Error("conflict"))).toBe("conflict");
    expect(taskErrorCode(new Error("Person not found"))).toBe("unknown");
  });

  it("maps zod errors to invalid or too_long", () => {
    const long = z.string().max(3).safeParse("abcd");
    const bad = z.uuid().safeParse("nope");
    expect(taskErrorCode(long.error)).toBe("too_long");
    expect(taskErrorCode(bad.error)).toBe("invalid");
  });

  it("reads Postgres codes, also when wrapped in cause", () => {
    expect(taskErrorCode({ code: "23505" })).toBe("conflict");
    expect(taskErrorCode(Object.assign(new Error("query failed"), { cause: { code: "23503" } }))).toBe("not_found");
    expect(taskErrorCode({ cause: { code: "22P02" } })).toBe("invalid");
  });

  it("falls back to unknown and never leaks the message", () => {
    expect(taskErrorCode(new Error('relation "tasks" does not exist'))).toBe("unknown");
    expect(taskErrorCode("boom")).toBe("unknown");
    expect(taskErrorCode({ code: "ECONNREFUSED" })).toBe("unknown");
  });
});

describe("asTaskErrorCode", () => {
  it("accepts known codes only", () => {
    expect(asTaskErrorCode("focus_limit")).toBe("focus_limit");
    expect(asTaskErrorCode("Task not found")).toBe("unknown");
    expect(asTaskErrorCode(undefined)).toBe("unknown");
  });
});
