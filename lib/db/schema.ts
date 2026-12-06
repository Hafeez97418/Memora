export const MEMORA_DB_NAME = "memora_local_db";
export const MEMORA_DB_VERSION = 2;
export const MAX_ATTACHMENTS_PER_ENTRY = 5;

/**
 * IndexedDB store index definitions for Dexie v1 (Phase 3).
 *
 * Note: IndexedDB does not allow `null` values inside compound index keys,
 * so `deleted_at` is indexed as a standalone field and active-row queries
 * filter `deleted_at === null` cleanly.
 */
export const MEMORA_DB_SCHEMA_V1 = {
  entries:
    "id, entry_date, updated_at, created_at, sync_state, deleted_at, timeline_id, *tags",
  attachments:
    "id, entry_id, sort_order, created_at, deleted_at, [entry_id+sort_order]",
} as const;

/**
 * IndexedDB store index definitions for Dexie v2 (Phase 4).
 *
 * Adds:
 * - `visibility` index on `entries` (migrates all legacy rows to `visibility: "private"`, `timeline_id: null`).
 * - `security` store for local PIN/passphrase lock salt, verifier, and throttling metadata.
 * - `meta` store for non-secret local device preferences (cached offline profile, lock prompt state).
 */
export const MEMORA_DB_SCHEMA_V2 = {
  entries:
    "id, entry_date, updated_at, created_at, sync_state, visibility, deleted_at, timeline_id, *tags",
  attachments:
    "id, entry_id, sort_order, created_at, deleted_at, [entry_id+sort_order]",
  security: "id",
  meta: "key",
} as const;
