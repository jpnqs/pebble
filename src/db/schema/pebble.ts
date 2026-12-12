/**
 * Pebble Mode progress, one row per user, and a log of what was already rewarded (so a task that is
 * reopened and finished again pays only once). The game rules live in `features/pebble/lib`.
 */
import { date, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Outfit } from "../../features/pebble/lib/items";
import type { PebbleStats } from "../../features/pebble/lib/progress";
import type { Streak } from "../../features/pebble/lib/streak";
import type { TrickId } from "../../features/pebble/lib/tricks";
import { users } from "./auth";
import { ownerId, timestamps } from "./_shared";

export const pebbleProgress = pgTable("pebble_progress", {
  userId: text()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  xp: integer().notNull().default(0),
  treats: integer().notNull().default(0),
  bestCatch: integer().notNull().default(0),
  /** Play XP earned on `playDay` (capped per day). */
  playDay: date(),
  playXp: integer().notNull().default(0),
  streak: jsonb().$type<Streak>().notNull(),
  outfit: jsonb().$type<Outfit>().notNull(),
  tricks: jsonb().$type<Partial<Record<TrickId, number>>>().notNull(),
  achievements: jsonb().$type<Record<string, string>>().notNull(),
  stats: jsonb().$type<PebbleStats>().notNull(),
  /** Only tasks and projects finished after this count, so a long history isn't paid out at once. */
  startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  ...timestamps,
});

export const pebbleRewards = pgTable(
  "pebble_rewards",
  {
    userId: ownerId(),
    /** "task" or "project". */
    kind: text().notNull(),
    refId: uuid().notNull(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind, t.refId] })],
);

export type PebbleProgressRow = typeof pebbleProgress.$inferSelect;
