/**
 * Task ↔ person links keep the moment they started (`task_people.created_at`, shown as "waiting
 * since"). Pure rules for re-setting links, shared by `server/tasks/actions.ts`; tested in links.test.ts.
 *
 * - A link that stays keeps its time, also when its follow-up date changes.
 * - Becoming "waiting on" starts the clock now: you weren't waiting on them while they were only related.
 * - Going back to "related" keeps the time (it isn't shown for related people).
 * - A new link starts now, unless the caller restores one it removed (undo passes the old time back).
 */
export type LinkRole = "related" | "waiting_on";

export function linkStartedAt(
  existing: { role: LinkRole; createdAt: Date } | undefined,
  role: LinkRole,
  now: Date,
  restored?: Date | null,
): Date {
  if (existing) return existing.role !== role && role === "waiting_on" ? now : existing.createdAt;
  return restored && restored.getTime() <= now.getTime() ? restored : now;
}
