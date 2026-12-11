CREATE TABLE "ai_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"api_key_enc" text,
	"api_key_hint" text,
	"quick_add_enabled" boolean DEFAULT true NOT NULL,
	"quick_add_model" text DEFAULT 'claude-opus-5-5' NOT NULL,
	"meetings_model" text DEFAULT 'claude-opus-5-5' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "summary" text;--> statement-breakpoint
ALTER TABLE "ai_settings" ADD CONSTRAINT "ai_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;