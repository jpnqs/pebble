import { describe, expect, it } from "vitest";
import {
  firstConnected,
  SEND_LIMIT_PER_DAY,
  checkInvite,
  checkSend,
  cleanReply,
  inviteExpiry,
  isMember,
  normalizeRule,
  otherUser,
  pairKey,
  personOf,
  ruleOf,
  sideOf,
  transition,
  undoAnswerAction,
  weekWith,
  canAddNote,
  isStaleRequest,
  STALE_REQUEST_DAYS,
  UNDO_ANSWER_MS,
  type StoredRule,
} from "./rules";

const conn = (ruleA: StoredRule = "ask", ruleB: StoredRule = "ask", status: "active" | "ended" = "active") => ({
  userA: "ann",
  userB: "ben",
  status,
  ruleA,
  ruleB,
  personA: "p-ben",
  personB: "p-ann",
});

describe("membership", () => {
  it("knows both sides and nobody else", () => {
    const c = conn();
    expect(sideOf(c, "ann")).toBe("a");
    expect(sideOf(c, "ben")).toBe("b");
    expect(sideOf(c, "eve")).toBeNull();
    expect(isMember(c, "eve")).toBe(false);
    expect(otherUser(c, "ann")).toBe("ben");
    expect(otherUser(c, "ben")).toBe("ann");
    expect(() => otherUser(c, "eve")).toThrow("not_member");
    expect(() => ruleOf(c, "eve")).toThrow("not_member");
    expect(() => personOf(c, "eve")).toThrow("not_member");
  });

  it("gives each side its own rule and Person", () => {
    const c = conn("ask", "off");
    expect(ruleOf(c, "ann")).toBe("ask");
    expect(ruleOf(c, "ben")).toBe("off");
    expect(personOf(c, "ann")).toBe("p-ben");
    expect(personOf(c, "ben")).toBe("p-ann");
  });

  it("keys a pair the same way round", () => {
    expect(pairKey("ben", "ann")).toBe(pairKey("ann", "ben"));
  });
});

describe("retired inbox rule", () => {
  it("counts as ask, so a send still waits for an answer", () => {
    expect(normalizeRule("inbox")).toBe("ask");
    expect(normalizeRule("off")).toBe("off");
    expect(ruleOf(conn("ask", "inbox"), "ben")).toBe("ask");
    expect(checkSend(conn("ask", "inbox"), "ann", 0)).toEqual({ ok: true, to: "ben" });
  });
});

describe("checkSend", () => {
  it("follows the receiver's rule", () => {
    expect(checkSend(conn("ask", "ask"), "ann", 0)).toEqual({ ok: true, to: "ben" });
    expect(checkSend(conn("ask", "off"), "ann", 0)).toEqual({ ok: false, error: "blocked" });
    // The sender's own rule doesn't matter.
    expect(checkSend(conn("off", "ask"), "ann", 0)).toEqual({ ok: true, to: "ben" });
  });

  it("refuses outsiders, ended connections and too many sends", () => {
    expect(checkSend(conn(), "eve", 0)).toEqual({ ok: false, error: "not_member" });
    expect(checkSend(conn("ask", "ask", "ended"), "ann", 0)).toEqual({ ok: false, error: "ended" });
    expect(checkSend(conn(), "ann", SEND_LIMIT_PER_DAY - 1)).toMatchObject({ ok: true });
    expect(checkSend(conn(), "ann", SEND_LIMIT_PER_DAY)).toEqual({ ok: false, error: "limit" });
  });
});

describe("transition", () => {
  it("lets the receiver answer and finish", () => {
    expect(transition("pending", "accept", "receiver")).toBe("accepted");
    expect(transition("pending", "decline", "receiver")).toBe("declined");
    expect(transition("accepted", "decline", "receiver")).toBe("declined");
    expect(transition("accepted", "done", "receiver")).toBe("done");
    expect(transition("done", "reopen", "receiver")).toBe("accepted");
  });

  it("lets the sender withdraw only an open request", () => {
    expect(transition("pending", "withdraw", "sender")).toBe("withdrawn");
    expect(transition("accepted", "withdraw", "sender")).toBeNull();
  });

  it("refuses the wrong side and finished handoffs", () => {
    expect(transition("pending", "accept", "sender")).toBeNull();
    expect(transition("pending", "withdraw", "receiver")).toBeNull();
    expect(transition("declined", "accept", "receiver")).toBeNull();
    expect(transition("withdrawn", "done", "receiver")).toBeNull();
    expect(transition("pending", "done", "receiver")).toBeNull();
  });
});

describe("checkInvite", () => {
  const now = new Date("2026-12-14T10:00:00Z");
  const invite = { userId: "ann", expiresAt: inviteExpiry(now), usedAt: null };

  it("works once, for a week, for someone else", () => {
    expect(checkInvite(invite, "ben", now)).toBe("ok");
    expect(checkInvite(invite, "ann", now)).toBe("own");
    expect(checkInvite({ ...invite, usedAt: now }, "ben", now)).toBe("used");
    expect(checkInvite(invite, "ben", new Date("2026-12-21T10:00:00Z"))).toBe("expired");
    expect(checkInvite(invite, "ben", new Date("2026-12-21T09:59:59Z"))).toBe("ok");
  });
});

describe("cleanReply", () => {
  it("keeps one trimmed line", () => {
    expect(cleanReply("  looks good,\n two comments ")).toBe("looks good, two comments");
    expect(cleanReply("   ")).toBeNull();
    expect(cleanReply(null)).toBeNull();
    expect(cleanReply("x".repeat(400))).toHaveLength(280);
  });
});

describe("firstConnected", () => {
  const connected = [
    { personId: "p-ben", connectionId: "c-ben" },
    { personId: null, connectionId: "c-unlinked" },
    { personId: "p-anna", connectionId: "c-anna" },
  ];

  it("picks the first linked person who is connected, in link order", () => {
    expect(firstConnected(["p-dana", "p-anna", "p-ben"], connected)?.connectionId).toBe("c-anna");
  });

  it("finds nobody when no linked person is connected", () => {
    expect(firstConnected(["p-dana"], connected)).toBeUndefined();
    expect(firstConnected([], connected)).toBeUndefined();
  });
});

describe("undoAnswerAction", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const accepted = { toUser: "ben", status: "accepted" as const };
  const declined = { toUser: "ben", status: "declined" as const };
  const answer = (type: string, at = ago(10_000), actorId: string | null = "ben", via: unknown = "manual") => ({ type, at, actorId, via });

  it("takes back a fresh accept or decline", () => {
    expect(undoAnswerAction(accepted, answer("task_accepted"), "ben", now)).toBe("unaccept");
    expect(undoAnswerAction(declined, answer("task_declined"), "ben", now)).toBe("undecline");
    expect(transition("accepted", "unaccept", "receiver")).toBe("pending");
    expect(transition("declined", "undecline", "receiver")).toBe("pending");
  });

  it("only for the receiver, by hand", () => {
    expect(undoAnswerAction(accepted, answer("task_accepted"), "ann", now)).toBeNull();
    expect(undoAnswerAction(accepted, answer("task_accepted", ago(1000), null), "ben", now)).toBeNull();
    // Deleting one's copy declines too, but that's not an answer to undo.
    expect(undoAnswerAction(declined, answer("task_declined", ago(1000), "ben", "task"), "ben", now)).toBeNull();
    expect(transition("accepted", "unaccept", "sender")).toBeNull();
  });

  it("only while it's still the latest thing that happened", () => {
    expect(undoAnswerAction(accepted, null, "ben", now)).toBeNull();
    expect(undoAnswerAction(accepted, answer("replied"), "ben", now)).toBeNull();
    expect(undoAnswerAction({ toUser: "ben", status: "done" }, answer("task_accepted"), "ben", now)).toBeNull();
    expect(undoAnswerAction(declined, answer("task_accepted"), "ben", now)).toBeNull();
  });

  it("only within the window", () => {
    expect(undoAnswerAction(accepted, answer("task_accepted", ago(UNDO_ANSWER_MS)), "ben", now)).toBe("unaccept");
    expect(undoAnswerAction(accepted, answer("task_accepted", ago(UNDO_ANSWER_MS + 1)), "ben", now)).toBeNull();
    expect(undoAnswerAction(accepted, answer("task_accepted", ago(-5000)), "ben", now)).toBeNull();
  });

  it("not after the sender sent the declined task again", () => {
    expect(undoAnswerAction(declined, answer("task_declined"), "ben", now, true)).toBeNull();
    expect(undoAnswerAction(accepted, answer("task_accepted"), "ben", now, true)).toBe("unaccept");
  });
});

describe("stale requests", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

  it("mentions a request after a few days, not before", () => {
    expect(STALE_REQUEST_DAYS).toBe(3);
    expect(isStaleRequest(daysAgo(2.9), now)).toBe(false);
    expect(isStaleRequest(daysAgo(3), now)).toBe(true);
    expect(isStaleRequest(daysAgo(10), now)).toBe(true);
  });

  it("allows one note, only while it waits", () => {
    expect(canAddNote({ status: "pending" }, 0)).toBe(true);
    expect(canAddNote({ status: "pending" }, 1)).toBe(false);
    expect(canAddNote({ status: "accepted" }, 0)).toBe(false);
    expect(canAddNote({ status: "withdrawn" }, 0)).toBe(false);
  });
});

describe("weekWith", () => {
  const start = new Date("2026-12-14T00:00:00Z");
  const before = new Date("2026-12-10T09:00:00Z");
  const during = new Date("2026-12-15T09:00:00Z");
  const h = (fromUser: string, status: "pending" | "accepted" | "declined" | "done" | "withdrawn", createdAt: Date, doneAt: Date | null = null) => ({
    fromUser,
    status,
    createdAt,
    doneAt,
  });

  it("is all zero with nothing this week", () => {
    expect(weekWith([], "ann", start)).toEqual({ sent: 0, done: 0, waiting: 0 });
    expect(weekWith([h("ann", "declined", before), h("ann", "done", before, before)], "ann", start)).toEqual({ sent: 0, done: 0, waiting: 0 });
  });

  it("counts what I sent this week, what got done this week and what I still wait on", () => {
    const list = [
      h("ann", "pending", during),
      h("ann", "accepted", before),
      h("ann", "done", before, during),
      h("ben", "done", during, during),
      h("ben", "pending", during),
      h("ann", "withdrawn", during),
    ];
    expect(weekWith(list, "ann", start)).toEqual({ sent: 2, done: 2, waiting: 2 });
    expect(weekWith(list, "ben", start)).toEqual({ sent: 2, done: 2, waiting: 1 });
  });
});
