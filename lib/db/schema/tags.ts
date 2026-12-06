import { sql } from "drizzle-orm";
import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * Table 6: TAGS
 * User-scoped organizational labels (always private to `user_id`, even when linked
 * to entries in shared timelines). Case-insensitive uniqueness per user is enforced.
 */
export const tags = pgTable(
  "tags",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("tags_user_id_idx").on(table.userId),
    uniqueIndex("tags_user_name_lower_uidx").on(
      table.userId,
      sql`lower(${table.name})`
    ),
  ]
);

export type DbTag = typeof tags.$inferSelect;
export type NewDbTag = typeof tags.$inferInsert;
