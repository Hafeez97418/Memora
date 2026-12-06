export const MEMORA_DB_NAME = "memora_local_db";
export const MEMORA_DB_VERSION = 1;
export const MAX_ATTACHMENTS_PER_ENTRY = 5;

/**
 * IndexedDB store index definitions for Dexie v1.
 *
 * Note: IndexedDB does not allow `null` values inside compound index keys,
 * so `deleted_at` is indexed as a standalone field and active-row queries
 * filter `deleted_at === null` cleanly. `[entry_id+sort_order]` uses string +
 * number keys, which is always valid and fast for ordered attachment fetches.
 */
export const MEMORA_DB_SCHEMA_V1 = {
  entries:
    "id, entry_date, updated_at, created_at, sync_state, deleted_at, timeline_id, *tags",
  attachments:
    "id, entry_id, sort_order, created_at, deleted_at, [entry_id+sort_order]",
} as const;
