ALTER TABLE "ai_settings" ALTER COLUMN "quick_add_model" SET DEFAULT 'newest:haiku';--> statement-breakpoint
ALTER TABLE "ai_settings" ALTER COLUMN "meetings_model" SET DEFAULT 'newest:opus';--> statement-breakpoint
ALTER TABLE "ai_settings" ALTER COLUMN "tasks_model" SET DEFAULT 'newest:haiku';--> statement-breakpoint
ALTER TABLE "ai_settings" ALTER COLUMN "projects_model" SET DEFAULT 'newest:sonnet';