import { describe, expect, it } from "vitest";
import { groupOneOnOnes, inOneOnOne } from "./one-on-one";

const task = (
  id: string,
  people: { id: string; role: "related" | "waiting_on" }[],
  extra: { status?: string; meetingId?: string | null } = {},
) => ({ id, status: extra.status ?? "open", meetingId: extra.meetingId ?? null, people });

const anna = { id: "a", name: "Anna" };
const bob = { id: "b", name: "Bob" };
const cleo = { id: "c", name: "Cleo" };

describe("groupOneOnOnes", () => {
  const tasks = [
    task("t1", [{ id: "a", role: "waiting_on" }]),
    task("t2", [{ id: "a", role: "related" }, { id: "b", role: "related" }]),
    task("t3", [{ id: "b", role: "waiting_on" }], { status: "done" }),
    task("t4", [{ id: "b", role: "related" }], { meetingId: "m1" }),
    task("t5", [{ id: "x", role: "related" }]),
  ];

  it("splits waiting and agenda per attendee, in attendee order", () => {
    const groups = groupOneOnOnes([bob, anna, cleo], tasks, "m1");
    expect(groups.map((g) => g.person.name)).toEqual(["Bob", "Anna"]);
    expect(groups[0]!.waiting).toEqual([]);
    expect(groups[0]!.agenda.map((t) => t.id)).toEqual(["t2"]);
    expect(groups[1]!.waiting.map((t) => t.id)).toEqual(["t1"]);
    expect(groups[1]!.agenda.map((t) => t.id)).toEqual(["t2"]);
  });

  it("leaves out done tasks, this meeting's own action items and people with nothing", () => {
    expect(groupOneOnOnes([cleo], tasks, "m1")).toEqual([]);
    expect(inOneOnOne(tasks[2]!, "b", "waiting_on", "m1")).toBe(false);
    expect(inOneOnOne(tasks[3]!, "b", "related", "m1")).toBe(false);
    expect(inOneOnOne(tasks[3]!, "b", "related", "m2")).toBe(true);
  });
});
