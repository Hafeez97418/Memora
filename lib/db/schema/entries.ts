import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { timelines } from "./timelines";
import { users } from "./users";

/**
 * Table 4: ENTRIES
 * Cloud journal entries with offline-compatible client UUIDs, `YYYY-MM-DD` entry_date,
 * version counter, and `deleted_at` tombstones for future Phase 6 synchronization.
 */
export const entries = pgTable(
  "entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    timelineId: uuid("timeline_id")
      .notNull()
      .references(() => timelines.id, { onDelete: "restrict" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    title: text("title").notNull().default(""),
    bodyMarkdown: text("body_markdown").notNull().default(""),
    entryDate: date("entry_date", { mode: "string" }).notNull(),
    locationName: text("location_name"),
    latitude: numeric("latitude", { precision: 9, scale: 6 }),
    longitude: numeric("longitude", { precision: 9, scale: 6 }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("entries_timeline_date_idx").on(table.timelineId, table.entryDate),
    index("entries_timeline_updated_idx").on(
      table.timelineId,
      table.updatedAt
    ),
    index("entries_author_id_idx").on(table.authorId),
    check("entries_version_positive_chk", sql`${table.version} >= 1`),
    check(
      "entries_latitude_range_chk",
      sql`${table.latitude} IS NULL OR (${table.latitude} >= -90 AND ${table.latitude} <= 90)`
    ),
    check(
      "entries_longitude_range_chk",
      sql`${table.longitude} IS NULL OR (${table.longitude} >= -180 AND ${table.longitude} <= 180)`
    ),
  ]
);

export type DbEntry = typeof entries.$inferSelect;
export type NewDbEntry = typeof entries.$inferInsert;
