/**
 * Connections between Pebble users: invite links, the connection itself (each side's rule and the
 * Person it is linked to), tasks handed from one to the other, and an append-only activity log
 * both sides can read. The first tables shared by two accounts: read them only through
 * `server/connections/*`, which checks that the user belongs to the connection.
 */
import { sql } from "drizzle-orm";
import { date, index, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth";
import { people, tasks } from "./planner";
import { id, ownerId } from "./_shared";

/**
 * What a user lets the other side do: send tasks as requests ("ask") or nothing ("off").
 * "inbox" (straight into the Inbox) is retired: migration 0014 moved it to "ask" and `normalizeRule()`
 * reads any leftover as "ask". It stays in the enum because Postgres can't drop an enum value cheaply.
 */
export const connectionRule = pgEnum("connection_rule", ["ask", "inbox", "off"]);
export const connectionStatus = pgEnum("connection_status", ["active", "ended"]);
export const handoffStatus = pgEnum("handoff_status", ["pending", "accepted", "declined", "done", "withdrawn"]);
/** How a handoff came about: sent by hand, or an AI suggestion the sender confirmed. */
export const handoffSource = pgEnum("handoff_source", ["manual", "ai"]);

export const connectionInvites = pgTable(
  "connection_invites",
  {
    id: id(),
    userId: ownerId(),
    /** sha256 of the token in the link; the token itself is never stored. */
    tokenHash: text().notNull().unique(),
    /** The inviter's Person this connection will be linked to, if the invite was made from one. */
    personId: uuid().references(() => people.id, { onDelete: "set null" }),
    /** The inviter's task to send as the first request once the invite is accepted. */
    taskId: uuid().references(() => tasks.id, { onDelete: "set null" }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    usedAt: timestamp({ withTimezone: true }),
    usedBy: text().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId)],
);

export const connections = pgTable(
  "connections",
  {
    id: id(),
    /** The user who made the invite. */
    userA: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The user who accepted it. */
    userB: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Both user ids, sorted and joined: one connection per pair, reused when they reconnect. */
    pairKey: text().notNull(),
    status: connectionStatus().notNull().default("active"),
    /** What A accepts from B, and B from A. */
    ruleA: connectionRule().notNull().default("ask"),
    ruleB: connectionRule().notNull().default("ask"),
    /** Each side's own Person for the other (their own label, their own notes). */
    personA: uuid().references(() => people.id, { onDelete: "set null" }),
    personB: uuid().references(() => people.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp({ withTimezone: true }),
  },
  (t) => [uniqueIndex().on(t.pairKey), index().on(t.userA), index().on(t.userB)],
);

export const handoffs = pgTable(
  "handoffs",
  {
    id: id(),
    connectionId: uuid()
      .notNull()
      .references(() => connections.id, { onDelete: "cascade" }),
    fromUser: ownerId(),
    toUser: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The sender's task (they wait on the receiver for it). */
    senderTaskId: uuid().references(() => tasks.id, { onDelete: "set null" }),
    /** The receiver's own copy, once there is one. */
    receiverTaskId: uuid().references(() => tasks.id, { onDelete: "set null" }),
    /** What was sent, kept for requests and the log (the receiver's copy can be renamed). */
    title: text().notNull(),
    notes: text().notNull().default(""),
    dueDate: date(),
    status: handoffStatus().notNull().default("pending"),
    source: handoffSource().notNull().default("manual"),
    /** One short line from the receiver. */
    reply: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    respondedAt: timestamp({ withTimezone: true }),
    doneAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index().on(t.connectionId, t.createdAt),
    index().on(t.toUser, t.status),
    index().on(t.senderTaskId),
    index().on(t.receiverTaskId),
  ],
);

/**
 * Who did what, when and how, for both sides to read. Insert-only: a trigger rejects updates
 * (see the migration); rows go only with the connection, i.e. when an account is deleted.
 */
export const connectionEvents = pgTable(
  "connection_events",
  {
    id: id(),
    connectionId: uuid()
      .notNull()
      .references(() => connections.id, { onDelete: "cascade" }),
    /** Null for what the system did on its own (e.g. an Inbox rule adding a task). */
    actorId: text().references(() => users.id, { onDelete: "set null" }),
    type: text().notNull(),
    handoffId: uuid().references(() => handoffs.id, { onDelete: "set null" }),
    /** Facts at the time (title, rule, how it happened), so the log reads the same later. */
    data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    /** Wall-clock time, not the transaction's: events written together keep their order. */
    at: timestamp({ withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [index().on(t.connectionId, t.at)],
);

export type ConnectionInvite = typeof connectionInvites.$inferSelect;
export type Connection = typeof connections.$inferSelect;
export type Handoff = typeof handoffs.$inferSelect;
export type ConnectionEvent = typeof connectionEvents.$inferSelect;
