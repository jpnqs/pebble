-- Sent tasks now always arrive as requests to accept or decline: the "inbox" rule (straight into
-- the receiver's Inbox) is retired. The enum keeps the value; the app reads it as "ask".
UPDATE "connections" SET "rule_a" = 'ask' WHERE "rule_a" = 'inbox';--> statement-breakpoint
UPDATE "connections" SET "rule_b" = 'ask' WHERE "rule_b" = 'inbox';
