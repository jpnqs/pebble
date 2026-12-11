/**
 * Bring-your-own-key AI settings, one row per user. Kept apart from `user_settings` so the
 * encrypted key never travels with the settings row that client components receive.
 */
import { boolean, pgTable, text } from "drizzle-orm/pg-core";
import { DEFAULT_MODELS } from "../../lib/ai/models";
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
  quickAddModel: text().notNull().default(DEFAULT_MODELS.quickAdd),
  meetingsModel: text().notNull().default(DEFAULT_MODELS.meetings),
  /** Small task helpers (inbox triage, steps, nudge drafts): a fast, cheap model is enough. */
  tasksModel: text().notNull().default(DEFAULT_MODELS.tasks),
  /** Project notes summaries and decisions. */
  projectsModel: text().notNull().default(DEFAULT_MODELS.projects),
  /** Buddy chat (questions and small changes through tools): a fast, cheap model is enough. */
  chatModel: text().notNull().default(DEFAULT_MODELS.chat),
  ...timestamps,
});

export type AiSettings = typeof aiSettings.$inferSelect;
