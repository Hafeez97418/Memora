import {
  bigserial,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { timelines } from "./timelines";

/**
 * Monotonic cloud change log backing cursor-based incremental sync pulls (`GET /api/v1/sync/pull`).
 * Using a PostgreSQL `bigserial` sequence avoids missed updates when multiple records
 * share identical timestamps.
 */
export const syncChanges = pgTable(
  "sync_changes",
  {
    seq: bigserial("seq", { mode: "number" }).primaryKey(),
    timelineId: uuid("timeline_id")
      .notNull()
      .references(() => timelines.id, { onDelete: "restrict" }),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    operation: text("operation").notNull(),
    entityVersion: integer("entity_version").notNull().default(1),
    changedAt: timestamp("changed_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("sync_changes_timeline_seq_idx").on(table.timelineId, table.seq),
    index("sync_changes_entity_seq_idx").on(
      table.entityType,
      table.entityId,
      table.seq
    ),
  ]
);

export type DbSyncChange = typeof syncChanges.$inferSelect;
export type NewDbSyncChange = typeof syncChanges.$inferInsert;
