import "server-only";
/**
 * Connection reads for pages and actions, always from one user's point of view: names are that
 * user's labels, events say "you" or "them". NOT server actions (they take a userId).
 */
import { createHash } from "node:crypto";
import { and, count, desc, eq, gt, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { db } from "@/db";
import { connectionEvents, connectionInvites, connections, handoffs, tasks, users, type Connection } from "@/db/schema";
import { STALE_REQUEST_DAYS, otherUser, weekWith, type WeekWith, pairKey, personOf, ruleOf, type EventType, type HandoffStatus, type Rule } from "@/features/connections/lib/rules";
import { namesFor } from "./core";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const mine = (userId: string) => or(eq(connections.userA, userId), eq(connections.userB, userId));

export type ConnectionSummary = {
  id: string;
  name: string;
  personId: string | null;
  /** What I accept from them. */
  myRule: Rule;
  /** What they accept from me. */
  theirRule: Rule;
  since: string;
};

function summarize(userId: string, c: Connection, name: string): ConnectionSummary {
  return {
    id: c.id,
    name,
    personId: personOf(c, userId),
    myRule: ruleOf(c, userId),
    theirRule: ruleOf(c, otherUser(c, userId)),
    since: c.createdAt.toISOString(),
  };
}

export async function listConnectionsFor(userId: string): Promise<ConnectionSummary[]> {
  const list = await db
    .select()
    .from(connections)
    .where(and(mine(userId), eq(connections.status, "active")))
    .orderBy(desc(connections.createdAt));
  const names = await namesFor(userId, list);
  return list.map((c) => summarize(userId, c, names.get(c.id)!)).sort((a, b) => a.name.localeCompare(b.name));
}

/** The active connection between `userId` and another account, seen from `userId`'s side. */
export async function connectionBetween(userId: string, otherUserId: string): Promise<ConnectionSummary | null> {
  if (userId === otherUserId) return null;
  const [c] = await db
    .select()
    .from(connections)
    .where(and(eq(connections.pairKey, pairKey(userId, otherUserId)), eq(connections.status, "active")));
  if (!c) return null;
  const names = await namesFor(userId, [c]);
  return summarize(userId, c, names.get(c.id)!);
}

export type EventView = {
  id: string;
  at: string;
  type: EventType;
  actor: "you" | "them" | "system";
  /** For task events: the viewer is the one the task was sent to. */
  toYou: boolean;
  /** The event's facts, without user ids. */
  data: Record<string, unknown>;
};

export type HandoffView = {
  id: string;
  direction: "sent" | "received";
  title: string;
  status: HandoffStatus;
  reply: string | null;
  source: "manual" | "ai";
  createdAt: string;
};

export type PersonConnection = ConnectionSummary & { events: EventView[]; handoffs: HandoffView[]; week: WeekWith };

/** The active connection linked to one of `userId`'s people, with its history and this week's counts. */
export async function personConnection(userId: string, personId: string, weekStart: Date): Promise<PersonConnection | null> {
  const list = await db
    .select()
    .from(connections)
    .where(and(mine(userId), eq(connections.status, "active"), or(eq(connections.personA, personId), eq(connections.personB, personId))));
  const c = list.find((x) => personOf(x, userId) === personId);
  if (!c) return null;
  const [names, events, sent, week] = await Promise.all([
    namesFor(userId, [c]),
    activity(userId, c.id),
    handoffsOf(userId, c.id),
    weekOf(userId, c.id, weekStart),
  ]);
  return { ...summarize(userId, c, names.get(c.id)!), events, handoffs: sent, week };
}

/** Sent, done and waiting since `weekStart` (see `weekWith`). */
async function weekOf(userId: string, connectionId: string, weekStart: Date): Promise<WeekWith> {
  const rows = await db
    .select({ fromUser: handoffs.fromUser, status: handoffs.status, createdAt: handoffs.createdAt, doneAt: handoffs.doneAt })
    .from(handoffs)
    .where(
      and(
        eq(handoffs.connectionId, connectionId),
        or(gte(handoffs.createdAt, weekStart), gte(handoffs.doneAt, weekStart), inArray(handoffs.status, ["pending", "accepted"])),
      ),
    );
  return weekWith(rows, userId, weekStart);
}

async function activity(userId: string, connectionId: string, limit = 50): Promise<EventView[]> {
  const rows = await db
    .select()
    .from(connectionEvents)
    .where(eq(connectionEvents.connectionId, connectionId))
    .orderBy(desc(connectionEvents.at))
    .limit(limit);
  return rows.map((e) => {
    const { receiver, ...data } = e.data;
    return {
      id: e.id,
      at: e.at.toISOString(),
      type: e.type as EventType,
      actor: e.actorId === null ? "system" : e.actorId === userId ? "you" : "them",
      toYou: receiver === userId,
      data,
    };
  });
}

async function handoffsOf(userId: string, connectionId: string, limit = 20): Promise<HandoffView[]> {
  const rows = await db
    .select()
    .from(handoffs)
    .where(eq(handoffs.connectionId, connectionId))
    .orderBy(desc(handoffs.createdAt))
    .limit(limit);
  return rows.map((h) => ({
    id: h.id,
    direction: h.fromUser === userId ? "sent" : "received",
    title: h.title,
    status: h.status,
    reply: h.reply,
    source: h.source,
    createdAt: h.createdAt.toISOString(),
  }));
}

/** `delivery` is null while they don't take tasks from me ("Off"); otherwise sends arrive as requests. */
export type ConnectedPerson = { connectionId: string; personId: string | null; name: string; delivery: "request" | null };

/** Who `userId` can send tasks to, and where they'd land (null = they're not taking any). */
export async function connectedPeople(userId: string): Promise<ConnectedPerson[]> {
  return (await listConnectionsFor(userId)).map((c) => ({
    connectionId: c.id,
    personId: c.personId,
    name: c.name,
    delivery: c.theirRule === "off" ? null : "request",
  }));
}

/** The latest note the sender added to each of these requests. */
async function notesOf(handoffIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (handoffIds.length === 0) return out;
  const rows = await db
    .select({ handoffId: connectionEvents.handoffId, data: connectionEvents.data })
    .from(connectionEvents)
    .where(and(inArray(connectionEvents.handoffId, handoffIds), eq(connectionEvents.type, "note_added")))
    .orderBy(connectionEvents.at);
  for (const r of rows) if (r.handoffId && typeof r.data.note === "string") out.set(r.handoffId, r.data.note);
  return out;
}

export type StaleRequest = { id: string; name: string; personId: string | null; title: string; createdAt: string; note: string | null };

/** Requests `userId` sent that are still unanswered after a few days, oldest first. */
export async function staleRequests(userId: string, now = new Date()): Promise<StaleRequest[]> {
  const rows = await db
    .select({ h: handoffs, c: connections })
    .from(handoffs)
    .innerJoin(connections, eq(connections.id, handoffs.connectionId))
    .where(
      and(
        eq(handoffs.fromUser, userId),
        eq(handoffs.status, "pending"),
        eq(connections.status, "active"),
        lte(handoffs.createdAt, new Date(now.getTime() - STALE_REQUEST_DAYS * 86_400_000)),
      ),
    )
    .orderBy(handoffs.createdAt);
  if (rows.length === 0) return [];
  const [names, notes] = await Promise.all([
    namesFor(
      userId,
      rows.map((r) => r.c),
    ),
    notesOf(rows.map((r) => r.h.id)),
  ]);
  return rows.map(({ h, c }) => ({
    id: h.id,
    name: names.get(c.id)!,
    personId: personOf(c, userId),
    title: h.title,
    createdAt: h.createdAt.toISOString(),
    note: notes.get(h.id) ?? null,
  }));
}

export type IncomingRequest = {
  id: string;
  from: string;
  /** A line the sender added while it waited. */
  note: string | null;
  title: string;
  notes: string;
  dueDate: string | null;
  source: "manual" | "ai";
  createdAt: string;
};

/** Tasks sent to `userId` that wait for an answer, oldest first. */
export async function incomingRequests(userId: string): Promise<IncomingRequest[]> {
  const rows = await db
    .select({ h: handoffs, c: connections })
    .from(handoffs)
    .innerJoin(connections, eq(connections.id, handoffs.connectionId))
    .where(and(eq(handoffs.toUser, userId), eq(handoffs.status, "pending"), eq(connections.status, "active")))
    .orderBy(handoffs.createdAt);
  const [names, notes] = await Promise.all([
    namesFor(
      userId,
      rows.map((r) => r.c),
    ),
    notesOf(rows.map((r) => r.h.id)),
  ]);
  return rows.map(({ h, c }) => ({
    id: h.id,
    from: names.get(c.id)!,
    note: notes.get(h.id) ?? null,
    title: h.title,
    notes: h.notes,
    dueDate: h.dueDate,
    source: h.source,
    createdAt: h.createdAt.toISOString(),
  }));
}

export async function countIncoming(userId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(handoffs)
    .innerJoin(connections, eq(connections.id, handoffs.connectionId))
    .where(and(eq(handoffs.toUser, userId), eq(handoffs.status, "pending"), eq(connections.status, "active")));
  return row?.n ?? 0;
}

export type TaskHandoff = {
  id: string;
  role: "sender" | "receiver";
  name: string;
  status: HandoffStatus;
  reply: string | null;
  createdAt: string;
};

/** The latest handoff this task of `userId`'s took part in, from either side. */
export async function taskHandoff(userId: string, taskId: string): Promise<TaskHandoff | null> {
  const [row] = await db
    .select({ h: handoffs, c: connections })
    .from(handoffs)
    .innerJoin(connections, eq(connections.id, handoffs.connectionId))
    .where(
      or(and(eq(handoffs.senderTaskId, taskId), eq(handoffs.fromUser, userId)), and(eq(handoffs.receiverTaskId, taskId), eq(handoffs.toUser, userId))),
    )
    .orderBy(desc(handoffs.createdAt))
    .limit(1);
  if (!row) return null;
  const names = await namesFor(userId, [row.c]);
  return {
    id: row.h.id,
    role: row.h.fromUser === userId ? "sender" : "receiver",
    name: names.get(row.c.id)!,
    status: row.h.status,
    reply: row.h.reply,
    createdAt: row.h.createdAt.toISOString(),
  };
}

export type InviteView = { id: string; expiresAt: string; inviter: string; personId: string | null };

/** An invite by its link token, with the inviter's account name (whatever its state). */
export async function inviteByToken(token: string) {
  const [row] = await db
    .select({ invite: connectionInvites, inviter: users.name })
    .from(connectionInvites)
    .innerJoin(users, eq(users.id, connectionInvites.userId))
    .where(eq(connectionInvites.tokenHash, hashToken(token)));
  return row ?? null;
}

/**
 * The task an invite of `userId`'s carries, while it can still be sent: theirs and open. Null once
 * it's done, cancelled or deleted (the invite then simply connects).
 */
export async function inviteTask(userId: string, taskId: string | null): Promise<{ id: string; title: string } | null> {
  if (!taskId) return null;
  const [row] = await db
    .select({ id: tasks.id, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), eq(tasks.status, "open")));
  return row ?? null;
}

/** `userId`'s invites that can still be used. */
export async function openInvites(userId: string) {
  return db
    .select({ id: connectionInvites.id, expiresAt: connectionInvites.expiresAt, createdAt: connectionInvites.createdAt, personId: connectionInvites.personId })
    .from(connectionInvites)
    .where(and(eq(connectionInvites.userId, userId), isNull(connectionInvites.usedAt), gt(connectionInvites.expiresAt, new Date())))
    .orderBy(desc(connectionInvites.createdAt));
}

/** Handoffs `from` sent in this connection in the last 24 hours (for the send limit). */
export async function sentLastDay(connectionId: string, from: string) {
  const [row] = await db
    .select({ n: count() })
    .from(handoffs)
    .where(and(eq(handoffs.connectionId, connectionId), eq(handoffs.fromUser, from), gt(handoffs.createdAt, new Date(Date.now() - 86_400_000))));
  return row?.n ?? 0;
}
