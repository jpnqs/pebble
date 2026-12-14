import "server-only";
/**
 * Keeps handoffs in step with the tasks on either side. Called by `server/tasks/actions.ts` after a
 * user changes or deletes one of their own tasks:
 * - the receiver finishing, reopening, cancelling or deleting their copy → done / reopened / declined;
 * - the sender cancelling or deleting a task still waiting for an answer → the request is withdrawn.
 * Never throws: a task change must not fail because of a connection.
 */
import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { handoffs } from "@/db/schema";
import { applyHandoff, memberConnection } from "./core";

type Change = "done" | "open" | "cancelled" | "deleted";

export async function syncHandoffs(userId: string, taskId: string, change: Change) {
  try {
    const linked = await db
      .select()
      .from(handoffs)
      .where(
        and(
          or(and(eq(handoffs.receiverTaskId, taskId), eq(handoffs.toUser, userId)), and(eq(handoffs.senderTaskId, taskId), eq(handoffs.fromUser, userId))),
          inArray(handoffs.status, ["pending", "accepted", "done"]),
        ),
      );
    for (const found of linked) {
      await db.transaction(async (tx) => {
        const [h] = await tx.select().from(handoffs).where(eq(handoffs.id, found.id)).for("update");
        if (!h) return;
        const c = await memberConnection(tx, userId, h.connectionId);
        const opts = { actorId: userId, via: "task" as const };
        if (h.toUser === userId && h.receiverTaskId === taskId) {
          if (change === "done" && h.status === "accepted") await applyHandoff(tx, c, h, "done", opts);
          else if (change === "open" && h.status === "done") await applyHandoff(tx, c, h, "reopen", opts);
          else if ((change === "cancelled" || change === "deleted") && h.status === "accepted") await applyHandoff(tx, c, h, "decline", opts);
        } else if (h.fromUser === userId && h.senderTaskId === taskId) {
          if ((change === "cancelled" || change === "deleted") && h.status === "pending") await applyHandoff(tx, c, h, "withdraw", opts);
        }
      });
    }
  } catch (e) {
    console.error("[connections] sync failed", e);
  }
}
