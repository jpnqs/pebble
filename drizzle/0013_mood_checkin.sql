ALTER TABLE "daily_logs" ADD COLUMN "mood" smallint;--> statement-breakpoint
ALTER TABLE "daily_logs" ADD COLUMN "mood_tags" text[];--> statement-breakpoint
ALTER TABLE "daily_logs" ADD COLUMN "mood_note" text;--> statement-breakpoint
ALTER TABLE "daily_logs" ADD COLUMN "mood_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "wellbeing" jsonb DEFAULT '{}'::jsonb NOT NULL;