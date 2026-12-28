DROP INDEX "content_items_type_slug_idx";--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "locale" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "translation_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "content_items_type_slug_locale_idx" ON "content_items" USING btree ("type","slug","locale") WHERE "content_items"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "content_items_translation_idx" ON "content_items" USING btree ("translation_key");