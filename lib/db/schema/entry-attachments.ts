import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { entries } from "./entries";

/**
 * Table 5: ENTRY_ATTACHMENTS
 * Stores cloud asset metadata only (Cloudinary public_id & secure_url remain nullable
 * until Phase 7 uploads). Never stores image binaries in PostgreSQL.
 */
export const entryAttachments = pgTable(
  "entry_attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => entries.id, { onDelete: "restrict" }),
    cloudinaryPublicId: text("cloudinary_public_id"),
    cloudinarySecureUrl: text("cloudinary_secure_url"),
    mimeType: text("mime_type").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    cloudinaryDeletedAt: timestamp("cloudinary_deleted_at", {
      withTimezone: true,
    }),
  },
  (table) => [
    index("entry_attachments_entry_sort_idx").on(
      table.entryId,
      table.sortOrder
    ),
    check("entry_attachments_width_positive_chk", sql`${table.width} > 0`),
    check("entry_attachments_height_positive_chk", sql`${table.height} > 0`),
    check(
      "entry_attachments_file_size_nonneg_chk",
      sql`${table.fileSizeBytes} >= 0`
    ),
    check(
      "entry_attachments_sort_order_nonneg_chk",
      sql`${table.sortOrder} >= 0`
    ),
  ]
);

export type DbEntryAttachment = typeof entryAttachments.$inferSelect;
export type NewDbEntryAttachment = typeof entryAttachments.$inferInsert;
