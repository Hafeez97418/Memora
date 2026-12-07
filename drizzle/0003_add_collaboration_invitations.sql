CREATE TYPE "public"."invitation_status" AS ENUM('pending', 'accepted', 'revoked', 'declined', 'expired');--> statement-breakpoint
CREATE TABLE "timeline_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"timeline_id" uuid NOT NULL,
	"inviter_id" uuid NOT NULL,
	"invitee_email" text NOT NULL,
	"role" timeline_role NOT NULL,
	"token_hash" text NOT NULL,
	"status" "invitation_status" DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "timeline_invitations_role_non_owner_chk" CHECK ("timeline_invitations"."role" IN ('contributor', 'viewer'))
);
--> statement-breakpoint
ALTER TABLE "timelines" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "timeline_invitations" ADD CONSTRAINT "timeline_invitations_timeline_id_timelines_id_fk" FOREIGN KEY ("timeline_id") REFERENCES "public"."timelines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "timeline_invitations" ADD CONSTRAINT "timeline_invitations_inviter_id_users_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "timeline_invitations_token_hash_uidx" ON "timeline_invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "timeline_invitations_pending_email_uidx" ON "timeline_invitations" USING btree ("timeline_id",lower("invitee_email")) WHERE "timeline_invitations"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "timeline_invitations_timeline_status_idx" ON "timeline_invitations" USING btree ("timeline_id","status");--> statement-breakpoint
CREATE INDEX "timeline_invitations_invitee_email_idx" ON "timeline_invitations" USING btree (lower("invitee_email"));