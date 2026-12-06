import { sql } from "drizzle-orm";
import {
  index,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { timelines } from "./timelines";
import { users } from "./users";

export const timelineRoleEnum = pgEnum("timeline_role", [
  "owner",
  "contributor",
  "viewer",
]);

export type TimelineRole = (typeof timelineRoleEnum.enumValues)[number];

/**
 * Table 3: TIMELINE_MEMBERS
 * Controls timeline membership and role-based permissions.
 * Revocation uses soft-delete (`deleted_at`) and never cascade-deletes entries.
 */
export const timelineMembers = pgTable(
  "timeline_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    timelineId: uuid("timeline_id")
      .notNull()
      .references(() => timelines.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    role: timelineRoleEnum("role").notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    // Prevents duplicate active memberships while preserving historical revoked rows
    uniqueIndex("timeline_members_active_unique_uidx")
      .on(table.timelineId, table.userId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("timeline_members_user_id_idx").on(table.userId),
    index("timeline_members_timeline_id_idx").on(table.timelineId),
  ]
);

export type DbTimelineMember = typeof timelineMembers.$inferSelect;
export type NewDbTimelineMember = typeof timelineMembers.$inferInsert;
