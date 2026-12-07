import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { timelines } from "./timelines";
import { timelineRoleEnum } from "./timeline-members";
import { users } from "./users";

export const invitationStatusEnum = pgEnum("invitation_status", [
  "pending",
  "accepted",
  "revoked",
  "declined",
  "expired",
]);

export type InvitationStatus = (typeof invitationStatusEnum.enumValues)[number];

/**
 * Table 10: TIMELINE_INVITATIONS
 * Stores cryptographically secure shared-timeline invitations.
 * Only the SHA-256 hex digest (`token_hash`) is stored — raw tokens are never persisted
 * and `token_hash` is never returned to browser clients.
 */
export const timelineInvitations = pgTable(
  "timeline_invitations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    timelineId: uuid("timeline_id")
      .notNull()
      .references(() => timelines.id, { onDelete: "restrict" }),
    inviterId: uuid("inviter_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    inviteeEmail: text("invitee_email").notNull(),
    role: timelineRoleEnum("role").notNull(),
    tokenHash: text("token_hash").notNull(),
    status: invitationStatusEnum("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("timeline_invitations_token_hash_uidx").on(table.tokenHash),
    // Prevents duplicate active pending invitations for the same email on the same timeline
    uniqueIndex("timeline_invitations_pending_email_uidx")
      .on(table.timelineId, sql`lower(${table.inviteeEmail})`)
      .where(sql`${table.status} = 'pending'`),
    index("timeline_invitations_timeline_status_idx").on(
      table.timelineId,
      table.status
    ),
    index("timeline_invitations_invitee_email_idx").on(
      sql`lower(${table.inviteeEmail})`
    ),
    check(
      "timeline_invitations_role_non_owner_chk",
      sql`${table.role} IN ('contributor', 'viewer')`
    ),
  ]
);

export type DbTimelineInvitation = typeof timelineInvitations.$inferSelect;
export type NewDbTimelineInvitation = typeof timelineInvitations.$inferInsert;
