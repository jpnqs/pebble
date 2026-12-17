import { describe, expect, it } from "vitest";
import { HISTORY_TURNS } from "./lib";
import { historyOf, latestOpenChanges, type ChatMessage } from "./store";

const msg = (i: number, patch: Partial<ChatMessage> = {}): ChatMessage => ({
  id: String(i),
  role: i % 2 === 0 ? "user" : "assistant",
  text: `message ${i}`,
  ...patch,
});

describe("historyOf", () => {
  it("sends only the last few turns, so long chats stay under the route's limit", () => {
    const history = historyOf(Array.from({ length: 60 }, (_, i) => msg(i)));
    expect(history).toHaveLength(HISTORY_TURNS);
    expect(history.at(-1)!.text).toBe("message 59");
  });

  it("leaves out failed replies and clips very long ones", () => {
    const history = historyOf([msg(0), msg(1, { failed: true }), msg(2), msg(3, { text: "x".repeat(9000) })]);
    expect(history.map((t) => t.text.slice(0, 9))).toEqual(["message 0", "message 2", "xxxxxxxxx"]);
    expect(history.at(-1)!.text.length).toBeLessThanOrEqual(5000);
  });

  it("leaves out /command messages and their widgets", () => {
    const history = historyOf([msg(0), msg(1), msg(2, { local: true, text: "/week" }), msg(3, { local: true, text: "" }), msg(4)]);
    expect(history.map((t) => t.text)).toEqual(["message 0", "message 1", "message 4"]);
  });

  it("notes what happened to suggested changes", () => {
    const changes = [{ kind: "focus", taskId: "t", title: "A", on: true }] as unknown as ChatMessage["changes"];
    const [turn] = historyOf([msg(1, { changes, changeState: "applied" })]);
    expect(turn!.text).toBe("message 1\n(1 suggested change: applied)");
  });
});

describe("latestOpenChanges", () => {
  const changes = [{ kind: "focus", taskId: "t", title: "A", on: true }] as unknown as ChatMessage["changes"];

  it("finds the newest card while it's open", () => {
    const list = [msg(1, { changes }), msg(2), msg(3, { changes }), msg(4)];
    expect(latestOpenChanges(list)?.id).toBe("3");
  });

  it("never reaches past the newest card once it's answered", () => {
    expect(latestOpenChanges([msg(1, { changes }), msg(3, { changes, changeState: "applied" })])).toBeNull();
    expect(latestOpenChanges([msg(1, { changes }), msg(3, { changes, changeState: "dismissed" })])).toBeNull();
  });

  it("is null without suggestions", () => {
    expect(latestOpenChanges([msg(0), msg(1)])).toBeNull();
    expect(latestOpenChanges([msg(1, { changes: [] })])).toBeNull();
  });

  it("never sends widgets back, only text", () => {
    const widgets = [{ spec: { kind: "waiting" }, asOf: "", today: "2026-01-01", data: { kind: "waiting", rows: [] } }] as unknown as ChatMessage["widgets"];
    const [turn] = historyOf([msg(1, { widgets })]);
    expect(Object.keys(turn!)).toEqual(["role", "text"]);
  });
});
