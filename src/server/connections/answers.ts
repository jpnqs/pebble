import "server-only";
/**
 * Small changes around a request: taking back an answer (the Undo on the accept / decline toast)
 * and the sender's one note on a request that still waits. The activity log is append-only, so an
 * undo is a new event (`accept_undone` / `decline_undone`), never an edit.
 * NOT server actions (they take a userId).
 */
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { connectionEvents, handoffs } from "@/db/schema";
import { db } from "@/db";
import { canAddNote, undoAnswerAction } from "@/features/connections/lib/rules";
import { ConnectionError, applyHandoff, logEvent, memberHandoff } from "./core";

export async function undoAnswerAs(userId: string, handoffId: string) {
  await db.transaction(async (tx) => {
    const { h, c } = await memberHandoff(tx, userId, handoffId);
    if (c.status !== "active") throw new ConnectionError("ended");
    const [last] = await tx
      .select()
      .from(connectionEvents)
      .where(eq(connectionEvents.handoffId, h.id))
      .orderBy(desc(connectionEvents.at))
      .limit(1);
    const [other] = h.senderTaskId
      ? await tx
          .select({ id: handoffs.id })
          .from(handoffs)
          .where(and(eq(handoffs.senderTaskId, h.senderTaskId), ne(handoffs.id, h.id), inArray(handoffs.status, ["pending", "accepted"])))
          .limit(1)
      : [];
    const action = undoAnswerAction(h, last ? { ...last, via: last.data.via } : null, userId, new Date(), Boolean(other));
    if (!action) throw new ConnectionError("not_allowed");
    await applyHandoff(tx, c, h, action, { actorId: userId, via: "manual" });
  });
}

/** The sender's one line on a request that still waits (`note` already cleaned). */
export async function addNoteAs(userId: string, handoffId: string, note: string) {
  await db.transaction(async (tx) => {
    const { h, c } = await memberHandoff(tx, userId, handoffId);
    if (h.fromUser !== userId) throw new ConnectionError("not_allowed");
    if (c.status !== "active") throw new ConnectionError("ended");
    const [notes] = await tx
      .select({ n: count() })
      .from(connectionEvents)
      .where(and(eq(connectionEvents.handoffId, h.id), eq(connectionEvents.type, "note_added")));
    if (!canAddNote(h, notes?.n ?? 0)) throw new ConnectionError("not_allowed");
    await logEvent(tx, { connectionId: c.id, actorId: userId, type: "note_added", handoffId: h.id, data: { title: h.title, note, receiver: h.toUser } });
  });
}
