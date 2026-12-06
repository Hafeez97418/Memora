import { index, pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";
import { entries } from "./entries";
import { tags } from "./tags";

/**
 * Table 7: ENTRY_TAGS
 * Many-to-many join table linking entries and user-scoped tags.
 */
export const entryTags = pgTable(
  "entry_tags",
  {
    entryId: uuid("entry_id")
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.entryId, table.tagId] }),
    index("entry_tags_tag_id_idx").on(table.tagId),
  ]
);

export type DbEntryTag = typeof entryTags.$inferSelect;
export type NewDbEntryTag = typeof entryTags.$inferInsert;
