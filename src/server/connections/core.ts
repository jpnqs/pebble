import "server-only";
/**
 * The one place that reads and changes connections and handoffs. Every function takes the acting
 * user and checks they belong to the connection (pure rules in `features/connections/lib/rules.ts`)
 * before touching anything; every change is written to the activity log in the same transaction.
 * NOT server actions (they take a userId): `features/connections/actions.ts` calls them.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { connectionEvents, connections, handoffs, people, users, type Connection, type Handoff } from "@/db/schema";
import { addDaysISO } from "@/lib/dates";
import { deleteTaskFor, insertInboxTask, linkWaiting, setTaskStatusFor, unlinkWaiting, type Tx } from "@/server/tasks/system";
import {
  isMember,
  otherUser,
  personOf,
  transition,
  type EventType,
  type HandoffAction,
  type Via,
} from "@/features/connections/lib/rules";

export type { Tx };

/** Errors the UI turns into messages (`connections.errors.*`). */
export class ConnectionError extends Error {}
const fail = (code: string): never => {
  throw new ConnectionError(code);
};

/** The connection, if `userId` belongs to it; "not_found" otherwise (outsiders learn nothing). */
export async function memberConnection(tx: Tx | typeof db, userId: string, id: string, opts: { lock?: boolean } = {}) {
  const q = tx.select().from(connections).where(eq(connections.id, id));
  const [row] = opts.lock ? await q.for("update") : await q;
  if (!row || !isMember(row, userId)) fail("not_found");
  return row!;
}

export async function logEvent(
  tx: Tx,
  e: { connectionId: string; actorId: string | null; type: EventType; handoffId?: string | null; data?: Record<string, unknown> },
) {
  await tx.insert(connectionEvents).values({
    connectionId: e.connectionId,
    actorId: e.actorId,
    type: e.type,
    handoffId: e.handoffId ?? null,
    data: e.data ?? {},
  });
}

/** A Person of `userId` with this name (any case), created when there's none. */
export async function ensurePerson(tx: Tx, userId: string, name: string) {
  const [existing] = await tx
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.userId, userId), sql`lower(${people.name}) = lower(${name})`))
    .limit(1);
  if (existing) return existing.id;
  const [created] = await tx.insert(people).values({ userId, name }).returning({ id: people.id });
  return created!.id;
}

/** Is `personId` one of `userId`'s people? */
export async function ownsPerson(tx: Tx | typeof db, userId: string, personId: string) {
  const [row] = await tx.select({ id: people.id }).from(people).where(and(eq(people.id, personId), eq(people.userId, userId)));
  return Boolean(row);
}

/**
 * How `viewer` calls the other side of each connection: their own Person's name, or else the
 * other account's name. Emails are never shown.
 */
export async function namesFor(viewer: string, list: Connection[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (list.length === 0) return names;
  const personIds = list.map((c) => personOf(c, viewer)).filter((id): id is string => Boolean(id));
  const userIds = list.map((c) => otherUser(c, viewer));
  const [ps, us] = await Promise.all([
    personIds.length ? db.select({ id: people.id, name: people.name }).from(people).where(inArray(people.id, personIds)) : [],
    db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds)),
  ]);
  for (const c of list) {
    const pid = personOf(c, viewer);
    names.set(c.id, ps.find((p) => p.id === pid)?.name ?? us.find((u) => u.id === otherUser(c, viewer))?.name ?? "?");
  }
  return names;
}

const DEFAULT_FOLLOW_UP_DAYS = 3;

/** A new handoff: a request at the top of the receiver's Inbox, until they accept or decline it. */
export async function createHandoff(
  tx: Tx,
  c: Connection,
  from: string,
  task: { id: string; title: string; notes: string; dueDate: string | null },
  opts: { source: "manual" | "ai"; today: string },
) {
  const to = otherUser(c, from);
  const [h] = await tx
    .insert(handoffs)
    .values({
      connectionId: c.id,
      fromUser: from,
      toUser: to,
      senderTaskId: task.id,
      title: task.title,
      notes: task.notes,
      dueDate: task.dueDate,
      source: opts.source,
    })
    .returning();
  // The sender now waits on them, nudged on the due date (or in a few days).
  const senderPerson = personOf(c, from);
  if (senderPerson) await linkWaiting(tx, task.id, senderPerson, task.dueDate ?? addDaysISO(opts.today, DEFAULT_FOLLOW_UP_DAYS));
  await logEvent(tx, {
    connectionId: c.id,
    actorId: from,
    type: "task_sent",
    handoffId: h!.id,
    data: { title: task.title, via: opts.source, delivery: "request", notes: task.notes !== "", receiver: to },
  });
  return h!;
}

/**
 * Changes a handoff (accept, decline, withdraw, done, reopen, or taking back an accept or decline)
 * if the rules allow it for this side,
 * with what follows on both sides, and logs it. `actorId` null = done by the system (older logs: the
 * retired Inbox rule accepting on the receiver's behalf).
 */
export async function applyHandoff(
  tx: Tx,
  c: Connection,
  h: Handoff,
  action: HandoffAction,
  opts: { actorId: string | null; via: Via; reply?: string | null },
) {
  const by = action === "withdraw" ? "sender" : "receiver";
  const next = transition(h.status, action, by);
  if (!next) fail("not_allowed");
  const now = new Date();
  const patch: Partial<Handoff> = { status: next! };
  if (action === "accept" || action === "decline") patch.respondedAt = now;
  if (action === "done") patch.doneAt = now;
  if (action === "reopen") patch.doneAt = null;
  if (opts.reply !== undefined && opts.reply !== null) patch.reply = opts.reply;
  // Taking an answer back: it waits for an answer again, without the reply that came with it.
  if (action === "unaccept" || action === "undecline") Object.assign(patch, { respondedAt: null, reply: null });
  if (action === "unaccept") {
    if (h.receiverTaskId) await deleteTaskFor(tx, h.toUser, h.receiverTaskId);
    patch.receiverTaskId = null;
  }

  if (action === "accept") {
    // Their own copy, in their Inbox, linked to their Person for the sender.
    const task = await insertInboxTask(tx, h.toUser, {
      title: h.title,
      notes: h.notes,
      dueDate: h.dueDate,
      personId: personOf(c, h.toUser),
    });
    patch.receiverTaskId = task.id;
  }
  const senderPerson = personOf(c, h.fromUser);
  if ((action === "decline" || action === "withdraw") && h.senderTaskId && senderPerson) {
    await unlinkWaiting(tx, h.senderTaskId, senderPerson);
  }
  // Their finishing closes the sender's waiting-on task, and reopening opens it again.
  if (action === "done" && h.senderTaskId) await setTaskStatusFor(tx, h.fromUser, h.senderTaskId, "done");
  if (action === "reopen" && h.senderTaskId) await setTaskStatusFor(tx, h.fromUser, h.senderTaskId, "open");
  // A decline taken back: the sender waits on them again, as when it was sent.
  if (action === "undecline" && h.senderTaskId && senderPerson) {
    await linkWaiting(tx, h.senderTaskId, senderPerson, h.dueDate ?? addDaysISO(h.createdAt.toISOString().slice(0, 10), DEFAULT_FOLLOW_UP_DAYS));
  }

  const [updated] = await tx.update(handoffs).set(patch).where(eq(handoffs.id, h.id)).returning();
  const type: EventType = {
    accept: "task_accepted",
    decline: "task_declined",
    withdraw: "task_withdrawn",
    done: "task_done",
    reopen: "task_reopened",
    unaccept: "accept_undone",
    undecline: "decline_undone",
  }[action] as EventType;
  await logEvent(tx, {
    connectionId: c.id,
    actorId: opts.actorId,
    type,
    handoffId: h.id,
    data: { title: h.title, via: opts.via, receiver: h.toUser, ...(opts.reply ? { reply: opts.reply } : {}) },
  });
  return updated!;
}

/** A handoff `userId` is part of, locked for the change, with its connection. */
export async function memberHandoff(tx: Tx, userId: string, handoffId: string) {
  const [h] = await tx.select().from(handoffs).where(eq(handoffs.id, handoffId)).for("update");
  if (!h || (h.fromUser !== userId && h.toUser !== userId)) fail("not_found");
  const c = await memberConnection(tx, userId, h!.connectionId);
  return { h: h!, c };
}
