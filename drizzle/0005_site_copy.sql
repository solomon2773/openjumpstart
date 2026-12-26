CREATE TABLE "imports" (
	"id" text PRIMARY KEY NOT NULL,
	"source_url" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"progress" text DEFAULT '' NOT NULL,
	"page_limit" integer NOT NULL,
	"report" jsonb,
	"verify_token" text NOT NULL,
	"verified_at" timestamp with time zone,
	"created_by_user_id" text,
	"created_by_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "import_id" text;--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "imports_created_idx" ON "imports" USING btree ("created_at");