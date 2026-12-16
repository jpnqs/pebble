import "server-only";
/**
 * Sending a task to a connected Pebble user, shared by the "Send to…" action and by linking a
 * connected person to a task (which sends it on its own). NOT server actions (they take a userId).
 */
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { handoffs, tasks, type Connection } from "@/db/schema";
import { checkSend, firstConnected } from "@/features/connections/lib/rules";
import { todayIn } from "@/lib/dates";
import { getSettings } from "@/server/context";
import { ConnectionError, applyHandoff, createHandoff, memberConnection, type Tx } from "./core";
import { connectedPeople, sentLastDay } from "./queries";

export type SendOptions = { taskId: string; connectionId: string; source: "manual" | "ai"; includeNotes: boolean };

/**
 * Sends one of `userId`'s open tasks as a request; throws a `ConnectionError` code when it can't.
 * Returns the new handoff's id (for the "Withdraw" on the sent toast).
 */
export async function sendTaskAs(userId: string, today: string, opts: SendOptions): Promise<string> {
  const sent = await sentLastDay(opts.connectionId, userId);
  return db.transaction(async (tx) => {
    const c = await memberConnection(tx, userId, opts.connectionId, { lock: true });
    return sendInTx(tx, c, userId, today, opts, sent);
  });
}

/** The send itself, inside a transaction that holds the connection (also used by accepting an invite). */
export async function sendInTx(
  tx: Tx,
  c: Connection,
  userId: string,
  today: string,
  opts: Omit<SendOptions, "connectionId">,
  sentLastDayCount: number,
): Promise<string> {
  const check = checkSend(c, userId, sentLastDayCount);
  if (!check.ok) throw new ConnectionError(check.error);
  const [task] = await tx
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, opts.taskId), eq(tasks.userId, userId)));
  if (!task || task.status !== "open") throw new ConnectionError("not_found");
  const [open] = await tx
    .select({ id: handoffs.id })
    .from(handoffs)
    .where(and(eq(handoffs.senderTaskId, task.id), inArray(handoffs.status, ["pending", "accepted"])))
    .limit(1);
  if (open) throw new ConnectionError("already_sent");
  const h = await createHandoff(
    tx,
    c,
    userId,
    { id: task.id, title: task.title, notes: opts.includeNotes ? task.notes : "", dueDate: task.dueDate },
    { source: opts.source, today },
  );
  return h.id;
}

/**
 * The task an invite carried, sent by the inviter once the invite is accepted (inside that
 * transaction). False when it can't go any more (done, deleted, already sent, or "Off"): the
 * connection still stands.
 */
export async function sendInviteTask(tx: Tx, c: Connection, inviter: string, taskId: string): Promise<boolean> {
  const settings = await getSettings(inviter);
  const sent = await sentLastDay(c.id, inviter);
  try {
    await sendInTx(tx, c, inviter, todayIn(settings.timezone), { taskId, source: "manual", includeNotes: false }, sent);
    return true;
  } catch (e) {
    if (e instanceof ConnectionError) return false;
    throw e;
  }
}

/** What linking people did on the other side, for a toast. */
export type LinkSync = { sentTo?: string; notSent?: { name: string; error: string }; withdrawn?: string[] };

/**
 * People just linked to a task: the first one who is a connected Pebble user gets the task as a
 * request (notes stay private). Nothing happens when none is connected or it was sent already.
 * People just unlinked who still have an unanswered request for it get it taken back.
 */
export async function syncLinkedPeople(
  userId: string,
  today: string,
  taskId: string,
  change: { added: string[]; removed: string[] },
): Promise<LinkSync> {
  const out: LinkSync = {};
  if (change.added.length === 0 && change.removed.length === 0) return out;
  const connected = await connectedPeople(userId);

  if (change.removed.length) {
    const pending = await db
      .select()
      .from(handoffs)
      .where(and(eq(handoffs.senderTaskId, taskId), eq(handoffs.fromUser, userId), eq(handoffs.status, "pending")));
    for (const h of pending) {
      const person = connected.find((c) => c.connectionId === h.connectionId);
      if (!person?.personId || !change.removed.includes(person.personId)) continue;
      await db.transaction(async (tx) => {
        const c = await memberConnection(tx, userId, h.connectionId, { lock: true });
        await applyHandoff(tx, c, h, "withdraw", { actorId: userId, via: "manual" });
      });
      (out.withdrawn ??= []).push(person.name);
    }
  }

  const target = firstConnected(change.added, connected);
  if (target) {
    try {
      await sendTaskAs(userId, today, { taskId, connectionId: target.connectionId, source: "manual", includeNotes: false });
      out.sentTo = target.name;
    } catch (e) {
      if (!(e instanceof ConnectionError)) throw e;
      // Linking someone to a task that's already with them (or someone else) isn't news.
      if (e.message !== "already_sent") out.notSent = { name: target.name, error: e.message };
    }
  }
  return out;
}
