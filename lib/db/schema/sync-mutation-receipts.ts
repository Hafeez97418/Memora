import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * Persistent server-side mutation idempotency receipts (`POST /api/v1/sync/push`).
 * Guarantees that retrying a previously committed mutation ID returns its recorded
 * outcome without applying the mutation twice or causing a false version conflict.
 */
export const syncMutationReceipts = pgTable(
  "sync_mutation_receipts",
  {
    mutationId: uuid("mutation_id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    operation: text("operation").notNull(),
    outcome: text("outcome").notNull(),
    serverVersion: integer("server_version"),
    responsePayload: jsonb("response_payload").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("sync_mutation_receipts_user_created_idx").on(
      table.userId,
      table.createdAt
    ),
  ]
);

export type DbSyncMutationReceipt = typeof syncMutationReceipts.$inferSelect;
export type NewDbSyncMutationReceipt = typeof syncMutationReceipts.$inferInsert;
