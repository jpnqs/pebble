import "server-only";
/**
 * Task writes Pebble makes on a user's behalf, not from their own click: a task someone sent them
 * landing in their Inbox (or leaving it when they undo accepting it), or the sender's "waiting on"
 * closing when the receiver finishes.
 * NOT server actions (they take a userId), so never export them from a "use server" module;
 * the user's own edits still go through `actions.ts`. Used by `server/connections/*`.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import { db } from "@/db";
import { taskPeople, tasks } from "@/db/schema";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A new open task at the top of `userId`'s Inbox, never scheduled: they decide when. */
export async function insertInboxTask(
  tx: Tx,
  userId: string,
  data: { title: string; notes: string; dueDate: string | null; personId?: string | null },
) {
  const [first] = await tx
    .select({ rank: tasks.rank })
    .from(tasks)
    .where(eq(tasks.userId, userId))
    .orderBy(asc(tasks.rank))
    .limit(1);
  const [task] = await tx
    .insert(tasks)
    .values({
      userId,
      title: data.title,
      notes: data.notes,
      list: "inbox",
      dueDate: data.dueDate,
      rank: generateKeyBetween(null, first?.rank ?? null),
    })
    .returning();
  if (data.personId) {
    await tx.insert(taskPeople).values({ taskId: task!.id, personId: data.personId, role: "related" }).onConflictDoNothing();
  }
  return task!;
}

/** Completes or reopens one of `userId`'s tasks (no recurrence handling: handed-off tasks are one-offs). */
export async function setTaskStatusFor(tx: Tx, userId: string, taskId: string, status: "open" | "done") {
  const [task] = await tx
    .update(tasks)
    .set({ status, completedAt: status === "done" ? new Date() : null })
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), eq(tasks.status, status === "done" ? "open" : "done")))
    .returning({ id: tasks.id });
  return Boolean(task);
}

/**
 * Marks `userId`'s task as waiting on their Person, with a follow-up day. A link that was already
 * "waiting on" keeps when it started; a related one starts waiting now (`lib/tasks/links.ts`).
 */
export async function linkWaiting(tx: Tx, taskId: string, personId: string, followUpDate: string) {
  await tx
    .insert(taskPeople)
    .values({ taskId, personId, role: "waiting_on", followUpDate })
    .onConflictDoUpdate({
      target: [taskPeople.taskId, taskPeople.personId],
      set: {
        role: "waiting_on",
        followUpDate,
        createdAt: sql`case when ${taskPeople.role} = 'waiting_on' then ${taskPeople.createdAt} else now() end`,
      },
    });
}

/** No longer waiting on that Person for this task (the task itself stays). */
export async function unlinkWaiting(tx: Tx, taskId: string, personId: string) {
  await tx
    .delete(taskPeople)
    .where(and(eq(taskPeople.taskId, taskId), eq(taskPeople.personId, personId), eq(taskPeople.role, "waiting_on")));
}

/** Removes `userId`'s task (with its subtasks), e.g. their copy of a request whose accept they undid. */
export async function deleteTaskFor(tx: Tx, userId: string, taskId: string) {
  await tx.delete(tasks).where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)));
}
