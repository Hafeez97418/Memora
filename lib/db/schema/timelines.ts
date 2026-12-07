import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * Table 2: TIMELINES
 * Represents both personal journals (`is_personal = true`) and shared timelines (`is_personal = false`).
 */
export const timelines = pgTable(
  "timelines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    description: text("description"),
    isPersonal: boolean("is_personal").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("timelines_owner_id_idx").on(table.ownerId),
    // Guarantees at most one active personal timeline per user even under concurrent sign-in races
    uniqueIndex("timelines_one_active_personal_per_owner_uidx")
      .on(table.ownerId)
      .where(sql`${table.isPersonal} = true AND ${table.deletedAt} IS NULL`),
  ]
);

export type DbTimeline = typeof timelines.$inferSelect;
export type NewDbTimeline = typeof timelines.$inferInsert;
