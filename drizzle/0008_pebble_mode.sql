CREATE TABLE "pebble_progress" (
	"user_id" text PRIMARY KEY NOT NULL,
	"xp" integer DEFAULT 0 NOT NULL,
	"treats" integer DEFAULT 0 NOT NULL,
	"best_catch" integer DEFAULT 0 NOT NULL,
	"play_day" date,
	"play_xp" integer DEFAULT 0 NOT NULL,
	"streak" jsonb NOT NULL,
	"outfit" jsonb NOT NULL,
	"tricks" jsonb NOT NULL,
	"achievements" jsonb NOT NULL,
	"stats" jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pebble_rewards" (
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"ref_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pebble_rewards_user_id_kind_ref_id_pk" PRIMARY KEY("user_id","kind","ref_id")
);
--> statement-breakpoint
ALTER TABLE "pebble_progress" ADD CONSTRAINT "pebble_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pebble_rewards" ADD CONSTRAINT "pebble_rewards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;