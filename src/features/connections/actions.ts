"use server";

/**
 * Connections between Pebble users: invites, rules, sending tasks and answering them. Each action
 * acts as the signed-in user; `server/connections/core.ts` checks membership and logs every change.
 */
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { connectionInvites, connections, handoffs, users } from "@/db/schema";
import { ConnectionError, applyHandoff, ensurePerson, logEvent, memberConnection, memberHandoff, ownsPerson } from "@/server/connections/core";
import {
  connectedPeople,
  countIncoming,
  hashToken,
  inviteTask,
  listConnectionsFor,
  openInvites,
  taskHandoff,
  type ConnectedPerson,
  type ConnectionSummary,
  type TaskHandoff,
} from "@/server/connections/queries";
import { addNoteAs, undoAnswerAs } from "@/server/connections/answers";
import { sendInviteTask, sendTaskAs } from "@/server/connections/send";
import { getUserContext } from "@/server/context";
import { RULES, checkInvite, cleanReply, inviteExpiry, pairKey, personColumn, ruleColumn, ruleOf, sideOf } from "./lib/rules";

export type ConnectionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

function done<T>(data: T): ConnectionResult<T> {
  revalidatePath("/", "layout");
  return { ok: true, data };
}

function failed(e: unknown): ConnectionResult<never> {
  if (e instanceof ConnectionError) return { ok: false, error: e.message };
  if (e instanceof z.ZodError) return { ok: false, error: "invalid" };
  console.error(e);
  return { ok: false, error: "failed" };
}

// ── Invites ──────────────────────────────────────────────────────────────────

/**
 * A single-use invite link token, valid for a week. Made from a Person, it links to them. It can
 * carry one of my open tasks, sent to them as the first request once they accept.
 */
export async function createInvite(
  personId?: string | null,
  taskId?: string | null,
): Promise<ConnectionResult<{ token: string; expiresAt: string; task: string | null }>> {
  try {
    const ctx = await getUserContext();
    const pid = personId ? z.uuid().parse(personId) : null;
    if (pid && !(await ownsPerson(db, ctx.userId, pid))) throw new ConnectionError("not_found");
    const task = taskId ? await inviteTask(ctx.userId, z.uuid().parse(taskId)) : null;
    if (taskId && !task) throw new ConnectionError("not_found");
    const token = randomBytes(18).toString("base64url");
    const expiresAt = inviteExpiry(new Date());
    await db.insert(connectionInvites).values({ userId: ctx.userId, tokenHash: hashToken(token), personId: pid, taskId: task?.id ?? null, expiresAt });
    return { ok: true, data: { token, expiresAt: expiresAt.toISOString(), task: task?.title ?? null } };
  } catch (e) {
    return failed(e);
  }
}

export async function listOpenInvites() {
  const ctx = await getUserContext();
  return (await openInvites(ctx.userId)).map((i) => ({ id: i.id, expiresAt: i.expiresAt.toISOString(), createdAt: i.createdAt.toISOString() }));
}

export async function revokeInvite(id: string): Promise<ConnectionResult> {
  try {
    const ctx = await getUserContext();
    await db
      .update(connectionInvites)
      .set({ expiresAt: new Date() })
      .where(and(eq(connectionInvites.id, z.uuid().parse(id)), eq(connectionInvites.userId, ctx.userId)));
    return { ok: true, data: null };
  } catch (e) {
    return failed(e);
  }
}

const acceptInput = z.object({
  token: z.string().min(10).max(100),
  /** One of my people to link, or a name for a new (or same-named) Person. */
  personId: z.uuid().nullish(),
  personName: z.string().trim().min(1).max(120).nullish(),
  rule: z.enum(RULES),
});

/**
 * Accepts an invite: connects both accounts (or reconnects them) and links each side's Person. A
 * task the invite carries is then sent through the normal path, so it waits in my Inbox as a
 * request (skipped when it was finished or deleted meanwhile, or when I chose "Off").
 */
export async function acceptInvite(input: z.input<typeof acceptInput>): Promise<ConnectionResult<{ personId: string; firstTask: boolean }>> {
  try {
    const ctx = await getUserContext();
    const data = acceptInput.parse(input);
    const me = ctx.userId;
    const result = await db.transaction(async (tx) => {
      const [invite] = await tx
        .select()
        .from(connectionInvites)
        .where(eq(connectionInvites.tokenHash, hashToken(data.token)))
        .for("update");
      if (!invite) throw new ConnectionError("invite_not_found");
      const state = checkInvite(invite, me, new Date());
      if (state !== "ok") throw new ConnectionError(`invite_${state}`);
      const inviter = invite.userId;

      const key = pairKey(inviter, me);
      const [existing] = await tx.select().from(connections).where(eq(connections.pairKey, key)).for("update");
      if (existing?.status === "active") throw new ConnectionError("already_connected");

      const [inviterUser, meUser] = await Promise.all([
        tx.select({ name: users.name }).from(users).where(eq(users.id, inviter)),
        tx.select({ name: users.name }).from(users).where(eq(users.id, me)),
      ]);
      // My Person for them: the one I picked, or one with their name (found or made).
      let myPerson: string;
      if (data.personId) {
        if (!(await ownsPerson(tx, me, data.personId))) throw new ConnectionError("not_found");
        myPerson = data.personId;
      } else myPerson = await ensurePerson(tx, me, data.personName ?? inviterUser[0]!.name);
      // Their Person for me: the one the invite was made from, or one with my name.
      const theirPerson = invite.personId && (await ownsPerson(tx, inviter, invite.personId)) ? invite.personId : await ensurePerson(tx, inviter, meUser[0]!.name);

      const values = {
        userA: inviter,
        userB: me,
        pairKey: key,
        status: "active" as const,
        ruleA: "ask" as const,
        ruleB: data.rule,
        personA: theirPerson,
        personB: myPerson,
        endedAt: null,
      };
      const [c] = existing
        ? await tx.update(connections).set({ ...values, createdAt: new Date() }).where(eq(connections.id, existing.id)).returning()
        : await tx.insert(connections).values(values).returning();
      await tx.update(connectionInvites).set({ usedAt: new Date(), usedBy: me }).where(eq(connectionInvites.id, invite.id));
      await logEvent(tx, { connectionId: c!.id, actorId: me, type: existing ? "reconnected" : "connected", data: { via: "invite", rule: data.rule } });
      const firstTask = invite.taskId ? await sendInviteTask(tx, c!, inviter, invite.taskId) : false;
      return { personId: myPerson, firstTask };
    });
    return done(result);
  } catch (e) {
    return failed(e);
  }
}

// ── Connections ──────────────────────────────────────────────────────────────

export async function listConnections(): Promise<ConnectionSummary[]> {
  const ctx = await getUserContext();
  return listConnectionsFor(ctx.userId);
}

/** Who I can send tasks to (for "Send to…", meeting suggestions and the palette). */
export async function listConnectedPeople(): Promise<ConnectedPerson[]> {
  const ctx = await getUserContext();
  return connectedPeople(ctx.userId);
}

/** What I accept from them. Logged, so they can see it changed. */
export async function setRule(connectionId: string, rule: string): Promise<ConnectionResult> {
  try {
    const ctx = await getUserContext();
    const next = z.enum(RULES).parse(rule);
    await db.transaction(async (tx) => {
      const c = await memberConnection(tx, ctx.userId, z.uuid().parse(connectionId), { lock: true });
      if (c.status !== "active") throw new ConnectionError("ended");
      const from = ruleOf(c, ctx.userId);
      if (from === next) return;
      await tx.update(connections).set({ [ruleColumn(sideOf(c, ctx.userId)!)]: next }).where(eq(connections.id, c.id));
      await logEvent(tx, { connectionId: c.id, actorId: ctx.userId, type: "rule_changed", data: { from, rule: next } });
    });
    return done(null);
  } catch (e) {
    return failed(e);
  }
}

/** Links the connection to another of my people (my own label; not logged, not shown to them). */
export async function linkPerson(connectionId: string, personId: string): Promise<ConnectionResult> {
  try {
    const ctx = await getUserContext();
    const pid = z.uuid().parse(personId);
    if (!(await ownsPerson(db, ctx.userId, pid))) throw new ConnectionError("not_found");
    const c = await memberConnection(db, ctx.userId, z.uuid().parse(connectionId));
    await db.update(connections).set({ [personColumn(sideOf(c, ctx.userId)!)]: pid }).where(eq(connections.id, c.id));
    return done(null);
  } catch (e) {
    return failed(e);
  }
}

/** Ends the connection for both. Open requests either way are withdrawn; the Person and the log stay. */
export async function disconnect(connectionId: string): Promise<ConnectionResult> {
  try {
    const ctx = await getUserContext();
    await db.transaction(async (tx) => {
      const c = await memberConnection(tx, ctx.userId, z.uuid().parse(connectionId), { lock: true });
      if (c.status !== "active") return;
      const open = await tx
        .update(handoffs)
        .set({ status: "withdrawn" })
        .where(and(eq(handoffs.connectionId, c.id), eq(handoffs.status, "pending")))
        .returning({ id: handoffs.id });
      await tx.update(connections).set({ status: "ended", endedAt: new Date() }).where(eq(connections.id, c.id));
      await logEvent(tx, { connectionId: c.id, actorId: ctx.userId, type: "disconnected", data: { withdrawn: open.length } });
    });
    return done(null);
  } catch (e) {
    return failed(e);
  }
}

// ── Handoffs ─────────────────────────────────────────────────────────────────

const sendInput = z.object({
  taskId: z.uuid(),
  connectionId: z.uuid(),
  source: z.enum(["manual", "ai"]).default("manual"),
  /** Notes can be private: they go along only when asked. */
  includeNotes: z.boolean().default(false),
});

/** Sends one of my open tasks. It waits in their Inbox as a request until they accept or decline it. */
export async function sendTask(input: z.input<typeof sendInput>): Promise<ConnectionResult<{ name: string; handoffId: string }>> {
  try {
    const ctx = await getUserContext();
    const data = sendInput.parse(input);
    const handoffId = await sendTaskAs(ctx.userId, ctx.today, data);
    const people = await connectedPeople(ctx.userId);
    return done({ name: people.find((p) => p.connectionId === data.connectionId)?.name ?? "", handoffId });
  } catch (e) {
    return failed(e);
  }
}

/** Accept or decline a task someone sent me, with an optional reply line. */
export async function respondToHandoff(handoffId: string, answer: "accept" | "decline", reply?: string | null): Promise<ConnectionResult<{ taskId: string | null }>> {
  try {
    const ctx = await getUserContext();
    const action = z.enum(["accept", "decline"]).parse(answer);
    const updated = await db.transaction(async (tx) => {
      const { h, c } = await memberHandoff(tx, ctx.userId, z.uuid().parse(handoffId));
      if (h.toUser !== ctx.userId) throw new ConnectionError("not_allowed");
      if (c.status !== "active") throw new ConnectionError("ended");
      return applyHandoff(tx, c, h, action, { actorId: ctx.userId, via: "manual", reply: cleanReply(reply) });
    });
    return done({ taskId: updated.receiverTaskId });
  } catch (e) {
    return failed(e);
  }
}

/**
 * Takes back my accept or decline (the toast's Undo): allowed for a short while and only if nothing
 * happened since (`undoAnswerAction`). The request waits in my Inbox again; an accepted copy goes.
 */
export async function undoAnswer(handoffId: string): Promise<ConnectionResult> {
  try {
    const ctx = await getUserContext();
    await undoAnswerAs(ctx.userId, z.uuid().parse(handoffId));
    return done(null);
  } catch (e) {
    return failed(e);
  }
}

/** Take back a request they haven't answered yet. */
export async function withdrawHandoff(handoffId: string): Promise<ConnectionResult> {
  try {
    const ctx = await getUserContext();
    await db.transaction(async (tx) => {
      const { h, c } = await memberHandoff(tx, ctx.userId, z.uuid().parse(handoffId));
      if (h.fromUser !== ctx.userId) throw new ConnectionError("not_allowed");
      await applyHandoff(tx, c, h, "withdraw", { actorId: ctx.userId, via: "manual" });
    });
    return done(null);
  } catch (e) {
    return failed(e);
  }
}

/** One short line back to the sender about a task I took on. */
export async function replyToHandoff(handoffId: string, text: string): Promise<ConnectionResult<{ reply: string }>> {
  try {
    const ctx = await getUserContext();
    const reply = cleanReply(z.string().max(2000).parse(text));
    if (!reply) throw new ConnectionError("invalid");
    await db.transaction(async (tx) => {
      const { h, c } = await memberHandoff(tx, ctx.userId, z.uuid().parse(handoffId));
      if (h.toUser !== ctx.userId || (h.status !== "accepted" && h.status !== "done")) throw new ConnectionError("not_allowed");
      if (c.status !== "active") throw new ConnectionError("ended");
      await tx.update(handoffs).set({ reply }).where(eq(handoffs.id, h.id));
      await logEvent(tx, { connectionId: c.id, actorId: ctx.userId, type: "replied", handoffId: h.id, data: { title: h.title, reply, receiver: h.toUser } });
    });
    return done({ reply });
  } catch (e) {
    return failed(e);
  }
}

/** One line added to a request of mine that's still waiting (once; shown on their request). */
export async function addRequestNote(handoffId: string, text: string): Promise<ConnectionResult<{ note: string }>> {
  try {
    const ctx = await getUserContext();
    const note = cleanReply(z.string().max(2000).parse(text));
    if (!note) throw new ConnectionError("invalid");
    await addNoteAs(ctx.userId, z.uuid().parse(handoffId), note);
    return done({ note });
  } catch (e) {
    return failed(e);
  }
}

/** For the task detail panel: was this task sent or received, and where does it stand? */
export async function getTaskHandoff(taskId: string): Promise<TaskHandoff | null> {
  const ctx = await getUserContext();
  return taskHandoff(ctx.userId, z.uuid().parse(taskId));
}

/** Requests waiting for my answer (polled by the shell). */
export async function getIncomingCount(): Promise<number> {
  const ctx = await getUserContext();
  return countIncoming(ctx.userId);
}

