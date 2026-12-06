CREATE TYPE "public"."timeline_role" AS ENUM('owner', 'contributor', 'viewer');--> statement-breakpoint
CREATE TABLE "entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"timeline_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"body_markdown" text DEFAULT '' NOT NULL,
	"entry_date" date NOT NULL,
	"location_name" text,
	"latitude" numeric(9, 6),
	"longitude" numeric(9, 6),
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "entries_version_positive_chk" CHECK ("entries"."version" >= 1),
	CONSTRAINT "entries_latitude_range_chk" CHECK ("entries"."latitude" IS NULL OR ("entries"."latitude" >= -90 AND "entries"."latitude" <= 90)),
	CONSTRAINT "entries_longitude_range_chk" CHECK ("entries"."longitude" IS NULL OR ("entries"."longitude" >= -180 AND "entries"."longitude" <= 180))
);
--> statement-breakpoint
CREATE TABLE "entry_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"cloudinary_public_id" text,
	"cloudinary_secure_url" text,
	"mime_type" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "entry_attachments_width_positive_chk" CHECK ("entry_attachments"."width" > 0),
	CONSTRAINT "entry_attachments_height_positive_chk" CHECK ("entry_attachments"."height" > 0),
	CONSTRAINT "entry_attachments_file_size_nonneg_chk" CHECK ("entry_attachments"."file_size_bytes" >= 0),
	CONSTRAINT "entry_attachments_sort_order_nonneg_chk" CHECK ("entry_attachments"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "entry_tags" (
	"entry_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "entry_tags_entry_id_tag_id_pk" PRIMARY KEY("entry_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"display_name" text,
	"avatar_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "display_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "avatar_url" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (
		SELECT 1 FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'name'
	) THEN
		UPDATE "public"."users" SET "display_name" = COALESCE("display_name", "name") WHERE "display_name" IS NULL;
		ALTER TABLE "public"."users" ALTER COLUMN "name" DROP NOT NULL;
	END IF;
	IF EXISTS (
		SELECT 1 FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'password'
	) THEN
		ALTER TABLE "public"."users" ALTER COLUMN "password" DROP NOT NULL;
	END IF;
END $$;
--> statement-breakpoint
CREATE TABLE "timelines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"is_personal" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "timeline_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"timeline_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" timeline_role NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_timeline_id_timelines_id_fk" FOREIGN KEY ("timeline_id") REFERENCES "public"."timelines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entry_attachments" ADD CONSTRAINT "entry_attachments_entry_id_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entry_tags" ADD CONSTRAINT "entry_tags_entry_id_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entry_tags" ADD CONSTRAINT "entry_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timelines" ADD CONSTRAINT "timelines_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timeline_members" ADD CONSTRAINT "timeline_members_timeline_id_timelines_id_fk" FOREIGN KEY ("timeline_id") REFERENCES "public"."timelines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timeline_members" ADD CONSTRAINT "timeline_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "entries_timeline_date_idx" ON "entries" USING btree ("timeline_id","entry_date");--> statement-breakpoint
CREATE INDEX "entries_timeline_updated_idx" ON "entries" USING btree ("timeline_id","updated_at");--> statement-breakpoint
CREATE INDEX "entries_author_id_idx" ON "entries" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "entry_attachments_entry_sort_idx" ON "entry_attachments" USING btree ("entry_id","sort_order");--> statement-breakpoint
CREATE INDEX "entry_tags_tag_id_idx" ON "entry_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_lower_uidx" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "timelines_owner_id_idx" ON "timelines" USING btree ("owner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "timelines_one_active_personal_per_owner_uidx" ON "timelines" USING btree ("owner_id") WHERE "timelines"."is_personal" = true AND "timelines"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "timeline_members_active_unique_uidx" ON "timeline_members" USING btree ("timeline_id","user_id") WHERE "timeline_members"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "timeline_members_user_id_idx" ON "timeline_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "timeline_members_timeline_id_idx" ON "timeline_members" USING btree ("timeline_id");--> statement-breakpoint
CREATE INDEX "tags_user_id_idx" ON "tags" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_user_name_lower_uidx" ON "tags" USING btree ("user_id",lower("name"));