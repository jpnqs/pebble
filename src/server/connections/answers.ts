import "server-only";
/**
 * Taking back an answer to a request (the Undo on the accept / decline toast). The activity log is
 * append-only, so the undo is a new event (`accept_undone` / `decline_undone`), never an edit.
 * NOT server actions (they take a userId).
 */
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { connectionEvents, handoffs } from "@/db/schema";
import { db } from "@/db";
import { undoAnswerAction } from "@/features/connections/lib/rules";
import { ConnectionError, applyHandoff, memberHandoff } from "./core";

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
