import { describe, expect, it } from "vitest";
import { UndoStack } from "./undo-stack";

describe("UndoStack", () => {
  const entry = (id: string) => ({ id, label: id, undo: () => id });

  it("pops newest first", () => {
    const s = new UndoStack();
    s.push(entry("a"));
    s.push(entry("b"));
    expect(s.pop()?.id).toBe("b");
    expect(s.pop()?.id).toBe("a");
    expect(s.pop()).toBeUndefined();
  });

  it("takes a specific entry only once", () => {
    const s = new UndoStack();
    s.push(entry("a"));
    s.push(entry("b"));
    expect(s.take("a")?.id).toBe("a");
    expect(s.take("a")).toBeUndefined();
    expect(s.size).toBe(1);
  });

  it("forgets the oldest entries past the limit", () => {
    const s = new UndoStack(2);
    ["a", "b", "c"].forEach((id) => s.push(entry(id)));
    expect(s.size).toBe(2);
    expect(s.pop()?.id).toBe("c");
    expect(s.pop()?.id).toBe("b");
  });
});
