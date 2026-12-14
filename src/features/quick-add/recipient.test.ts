import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "./parse";
import { pickRecipient, type ConnectedOption } from "./recipient";

const options: ConnectedOption[] = [
  { name: "Anna Weber", connection: { id: "c-anna", canSend: true } },
  { name: "Ben", connection: { id: "c-ben", canSend: false } },
  { name: "Chiara", connection: { id: "c-chiara", canSend: true } },
  { name: "Dana" },
];

const pick = (text: string) => pickRecipient(parseQuickAdd(text, { today: "2026-12-14", weekStartsOn: 1 }), options);

describe("pickRecipient", () => {
  it("sends to a connected @ person, matching names case-insensitively", () => {
    expect(pick("Review spec @anna-weber")).toEqual({ sendTo: { connectionId: "c-anna", name: "Anna Weber" }, blocked: [], extra: [] });
  });

  it("never sends for !@ (private)", () => {
    expect(pick("Review spec !@anna-weber")).toEqual({ blocked: [], extra: [] });
  });

  it("ignores people who aren't connected", () => {
    expect(pick("Lunch @dana @someone-new")).toEqual({ blocked: [], extra: [] });
  });

  it("reports connected people who are not taking tasks", () => {
    expect(pick("Ask @ben")).toEqual({ blocked: ["Ben"], extra: [] });
  });

  it("sends to the first connected person only", () => {
    expect(pick("Sync @ben @chiara @anna-weber")).toEqual({
      sendTo: { connectionId: "c-chiara", name: "Chiara" },
      blocked: ["Ben"],
      extra: ["Anna Weber"],
    });
  });

  it("skips private mentions when choosing the first", () => {
    expect(pick("Sync !@chiara @anna-weber").sendTo).toEqual({ connectionId: "c-anna", name: "Anna Weber" });
  });

  it("waiting phrases stay private", () => {
    expect(pick("Budget wait @anna-weber")).toEqual({ blocked: [], extra: [] });
  });
});
