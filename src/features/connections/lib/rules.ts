/**
 * Rules for connections between Pebble users. Pure (tested): who belongs to a connection, what the
 * receiver's rule does with a sent task, how a handoff may change, when an invite still works.
 * Server code (`server/connections/*`) runs every read and write through these.
 */

/**
 * What a user accepts from the other side: their tasks as requests to accept or decline, or none.
 * A sent task always waits in the receiver's Inbox for their answer; nothing lands unasked.
 */
export const RULES = ["ask", "off"] as const;
export type Rule = (typeof RULES)[number];
/** As stored: "inbox" (straight into the Inbox) was retired and counts as "ask". */
export type StoredRule = Rule | "inbox";

/** A stored rule as it applies today. */
export const normalizeRule = (rule: StoredRule): Rule => (rule === "off" ? "off" : "ask");

export const HANDOFF_STATUSES = ["pending", "accepted", "declined", "done", "withdrawn"] as const;
export type HandoffStatus = (typeof HANDOFF_STATUSES)[number];

/** Invites work for a week, once. */
export const INVITE_DAYS = 7;
/** Sends per sender and connection in 24 hours; more looks like a runaway script, not a person. */
export const SEND_LIMIT_PER_DAY = 20;
export const REPLY_MAX = 280;
/** A request still unanswered after this many days shows as "Still waiting on…" on Waiting on. */
export const STALE_REQUEST_DAYS = 3;

type Members = { userA: string; userB: string };
type WithRules = Members & { status: "active" | "ended"; ruleA: StoredRule; ruleB: StoredRule };
type WithPeople = Members & { personA: string | null; personB: string | null };

/** One connection per pair, whoever invited whom. */
export const pairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);

export function sideOf(c: Members, userId: string): "a" | "b" | null {
  if (c.userA === userId) return "a";
  if (c.userB === userId) return "b";
  return null;
}

export const isMember = (c: Members, userId: string) => sideOf(c, userId) !== null;

/** The other person in the connection. Throws for someone outside it. */
export function otherUser(c: Members, userId: string) {
  const side = sideOf(c, userId);
  if (!side) throw new Error("not_member");
  return side === "a" ? c.userB : c.userA;
}

/** What `userId` accepts from the other side. */
export function ruleOf(c: WithRules, userId: string): Rule {
  const side = sideOf(c, userId);
  if (!side) throw new Error("not_member");
  return normalizeRule(side === "a" ? c.ruleA : c.ruleB);
}

/** `userId`'s own Person for the other side. */
export function personOf(c: WithPeople, userId: string) {
  const side = sideOf(c, userId);
  if (!side) throw new Error("not_member");
  return side === "a" ? c.personA : c.personB;
}

/** The columns to change for `userId`'s rule or Person. */
export const ruleColumn = (side: "a" | "b") => (side === "a" ? "ruleA" : "ruleB");
export const personColumn = (side: "a" | "b") => (side === "a" ? "personA" : "personB");

export type SendCheck = { ok: true; to: string } | { ok: false; error: "not_member" | "ended" | "blocked" | "limit" };

/** Can `from` send a task now? Only the receiver's rule can stop it; it always arrives as a request. */
export function checkSend(c: WithRules, from: string, sentLastDay: number): SendCheck {
  if (!isMember(c, from)) return { ok: false, error: "not_member" };
  if (c.status !== "active") return { ok: false, error: "ended" };
  const to = otherUser(c, from);
  const rule = ruleOf(c, to);
  if (rule === "off") return { ok: false, error: "blocked" };
  if (sentLastDay >= SEND_LIMIT_PER_DAY) return { ok: false, error: "limit" };
  return { ok: true, to };
}

/**
 * Who of the people just linked to a task gets it: the first one (in the order they were linked)
 * who is one of my connected Pebble users.
 */
export function firstConnected<C extends { personId: string | null }>(personIds: readonly string[], connected: readonly C[]): C | undefined {
  for (const id of personIds) {
    const match = connected.find((c) => c.personId === id);
    if (match) return match;
  }
  return undefined;
}

export type HandoffAction = "accept" | "decline" | "withdraw" | "done" | "reopen" | "unaccept" | "undecline";

const TRANSITIONS: Record<HandoffAction, { by: "sender" | "receiver"; from: HandoffStatus[]; to: HandoffStatus }> = {
  accept: { by: "receiver", from: ["pending"], to: "accepted" },
  // Declining later (cancelling or deleting one's copy) is a decline too.
  decline: { by: "receiver", from: ["pending", "accepted"], to: "declined" },
  withdraw: { by: "sender", from: ["pending"], to: "withdrawn" },
  done: { by: "receiver", from: ["accepted"], to: "done" },
  reopen: { by: "receiver", from: ["done"], to: "accepted" },
  // Taking an answer back (the toast's Undo): the request waits again. See `undoAnswerAction`.
  unaccept: { by: "receiver", from: ["accepted"], to: "pending" },
  undecline: { by: "receiver", from: ["declined"], to: "pending" },
};

/** The status after `action` by `by`, or null when it isn't allowed. */
export function transition(status: HandoffStatus, action: HandoffAction, by: "sender" | "receiver"): HandoffStatus | null {
  const rule = TRANSITIONS[action];
  return rule.by === by && rule.from.includes(status) ? rule.to : null;
}

/** How long the receiver can take back an accept or decline (the toast's Undo). */
export const UNDO_ANSWER_MS = 2 * 60_000;

/**
 * Can `userId` take back their answer to this request, and how? Only the receiver, only their own
 * answer by hand that is still the request's latest event (so nothing happened since, on either
 * side), only for a short while, and for a decline only while the sender hasn't sent the task
 * again (`otherOpen`: another pending or accepted request for the same task). The log stays as it
 * is: the undo is a new event.
 */
export function undoAnswerAction(
  h: { toUser: string; status: HandoffStatus },
  last: { type: string; actorId: string | null; via?: unknown; at: Date } | null,
  userId: string,
  now: Date,
  otherOpen = false,
): "unaccept" | "undecline" | null {
  if (h.toUser !== userId || !last || last.actorId !== userId || last.via !== "manual") return null;
  const age = now.getTime() - last.at.getTime();
  if (age < 0 || age > UNDO_ANSWER_MS) return null;
  const action = last.type === "task_accepted" ? "unaccept" : last.type === "task_declined" && !otherOpen ? "undecline" : null;
  return action && transition(h.status, action, "receiver") ? action : null;
}

/** Is a request sent at `sentAt` still waiting long enough to mention? (Only pending ones are asked.) */
export const isStaleRequest = (sentAt: Date, now: Date) => now.getTime() - sentAt.getTime() >= STALE_REQUEST_DAYS * 86_400_000;

/** The sender may add one short note to a request that's still waiting; more would be nagging. */
export const canAddNote = (h: { status: HandoffStatus }, notesSoFar: number) => h.status === "pending" && notesSoFar === 0;

/** "This week with {name}" on the person page: what went back and forth since the week began. */
export type WeekWith = { sent: number; done: number; waiting: number };

/**
 * From `userId`'s side: tasks I sent them this week, tasks finished this week (either way), and my
 * requests still open with them now (waiting for an answer or accepted, not done yet).
 */
export function weekWith(
  list: readonly { fromUser: string; status: HandoffStatus; createdAt: Date; doneAt: Date | null }[],
  userId: string,
  weekStart: Date,
): WeekWith {
  const since = weekStart.getTime();
  const out: WeekWith = { sent: 0, done: 0, waiting: 0 };
  for (const h of list) {
    const mine = h.fromUser === userId;
    if (mine && h.createdAt.getTime() >= since) out.sent++;
    if (h.status === "done" && h.doneAt && h.doneAt.getTime() >= since) out.done++;
    if (mine && (h.status === "pending" || h.status === "accepted")) out.waiting++;
  }
  return out;
}

export type InviteCheck = "ok" | "expired" | "used" | "own";

export function checkInvite(invite: { userId: string; expiresAt: Date; usedAt: Date | null }, userId: string, now: Date): InviteCheck {
  if (invite.usedAt) return "used";
  if (invite.expiresAt.getTime() <= now.getTime()) return "expired";
  if (invite.userId === userId) return "own";
  return "ok";
}

export const inviteExpiry = (now: Date) => new Date(now.getTime() + INVITE_DAYS * 86_400_000);

/** Everything the activity log records. */
export const EVENT_TYPES = [
  "connected",
  "reconnected",
  "disconnected",
  "rule_changed",
  "task_sent",
  "task_accepted",
  "task_declined",
  "task_withdrawn",
  "task_done",
  "task_reopened",
  "replied",
  "accept_undone",
  "decline_undone",
  "note_added",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** How something happened, as the log tells it. */
export type Via = "manual" | "ai" | "rule" | "task";

/** A reply line as stored: trimmed, one line, capped; empty means none. */
export function cleanReply(text: string | null | undefined) {
  const line = (text ?? "").replace(/\s+/g, " ").trim().slice(0, REPLY_MAX);
  return line || null;
}
