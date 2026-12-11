/**
 * Bring-your-own-key AI settings, one row per user. Kept apart from `user_settings` so the
 * encrypted key never travels with the settings row that client components receive.
 */
import { boolean, pgTable, text } from "drizzle-orm/pg-core";
import { users } from "./auth";
import { timestamps } from "./_shared";

export const aiSettings = pgTable("ai_settings", {
  userId: text()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Anthropic API key, AES-256-GCM encrypted (see `server/ai/secret.ts`). Never sent to the client. */
  apiKeyEnc: text(),
  /** Last four characters of the key, to show which key is saved. */
  apiKeyHint: text(),
  /** Let quick add interpret free text with Claude. */
  quickAddEnabled: boolean().notNull().default(true),
  quickAddModel: text().notNull().default("claude-opus-5-5"),
  meetingsModel: text().notNull().default("claude-opus-5-5"),
  /** Small task helpers (inbox triage, steps, nudge drafts): a fast, cheap model is enough. */
  tasksModel: text().notNull().default("claude-haiku-5-5"),
  /** Project notes summaries and decisions. */
  projectsModel: text().notNull().default("claude-sonnet-5-5"),
  ...timestamps,
});

export type AiSettings = typeof aiSettings.$inferSelect;
