/**
 * Focus sessions: one task, worked on in the focus screen (`features/focus`), saved when it ends.
 * Shown quietly on the task ("focused 2× · 75 min"); the timer itself lives on the device.
 */
import { boolean, index, integer, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { tasks } from "./planner";
import { id, ownerId } from "./_shared";

export const focusSessions = pgTable(
  "focus_sessions",
  {
    id: id(),
    userId: ownerId(),
    /** Kept when the task is deleted, so today's focused minutes still add up. */
    taskId: uuid().references(() => tasks.id, { onDelete: "set null" }),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    endedAt: timestamp({ withTimezone: true }).notNull(),
    /** Minutes actually focused (pauses not counted). */
    minutes: integer().notNull(),
    /** The timer that was chosen; null = open-ended. */
    plannedMin: integer(),
    /** The task was marked done from the focus screen. */
    completedTask: boolean().notNull().default(false),
  },
  (t) => [index().on(t.userId, t.startedAt), index().on(t.taskId)],
);

export type FocusSession = typeof focusSessions.$inferSelect;
