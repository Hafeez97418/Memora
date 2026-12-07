export const MEMORA_DB_NAME = "memora_local_db";
export const MEMORA_DB_VERSION = 6;
export const MAX_ATTACHMENTS_PER_ENTRY = 5;

/**
 * IndexedDB store index definitions for Dexie v1 (Phase 3).
 */
export const MEMORA_DB_SCHEMA_V1 = {
  entries:
    "id, entry_date, updated_at, created_at, sync_state, deleted_at, timeline_id, *tags",
  attachments:
    "id, entry_id, sort_order, created_at, deleted_at, [entry_id+sort_order]",
} as const;

/**
 * IndexedDB store index definitions for Dexie v2 (Phase 4).
 */
export const MEMORA_DB_SCHEMA_V2 = {
  entries:
    "id, entry_date, updated_at, created_at, sync_state, visibility, deleted_at, timeline_id, *tags",
  attachments:
    "id, entry_id, sort_order, created_at, deleted_at, [entry_id+sort_order]",
  security: "id",
  meta: "key",
} as const;

/**
 * IndexedDB store index definitions for Dexie v3 (Phase 6 — Cloud Synchronization).
 *
 * Adds:
 * - `sync_mutations`: durable transactional queue of pending cloud mutations.
 * - `sync_conflicts`: preserved local + cloud snapshots when version conflicts occur.
 * - `sync_state`: durable incremental pull cursor, sync timestamps, and fallback lease.
 */
export const MEMORA_DB_SCHEMA_V3 = {
  entries:
    "id, entry_date, updated_at, created_at, sync_state, visibility, deleted_at, timeline_id, *tags",
  attachments:
    "id, entry_id, sort_order, created_at, deleted_at, [entry_id+sort_order]",
  security: "id",
  meta: "key",
  sync_mutations:
    "id, entity_id, entity_type, status, next_retry_at, created_at, [entity_type+entity_id], [status+next_retry_at]",
  sync_conflicts: "id, entry_id, resolved_at, created_at",
  sync_state: "key",
} as const;

/**
 * IndexedDB store index definitions for Dexie v4 (Phase 7 — Image & Media Management).
 *
 * Indexes `upload_state` on `attachments` for durable offline-first Cloudinary upload queuing.
 */
export const MEMORA_DB_SCHEMA_V4 = {
  entries:
    "id, entry_date, updated_at, created_at, sync_state, visibility, deleted_at, timeline_id, *tags",
  attachments:
    "id, entry_id, sort_order, created_at, deleted_at, upload_state, [entry_id+sort_order]",
  security: "id",
  meta: "key",
  sync_mutations:
    "id, entity_id, entity_type, status, next_retry_at, created_at, [entity_type+entity_id], [status+next_retry_at]",
  sync_conflicts: "id, entry_id, resolved_at, created_at",
  sync_state: "key",
} as const;

/**
 * IndexedDB store index definitions for Dexie v5 (Phase 8 — Organization & Search).
 *
 * Adds:
 * - `tags`: local-first user tag catalog with case-insensitive uniqueness (`&name_lower`).
 */
export const MEMORA_DB_SCHEMA_V5 = {
  entries:
    "id, entry_date, updated_at, created_at, sync_state, visibility, deleted_at, timeline_id, *tags",
  attachments:
    "id, entry_id, sort_order, created_at, deleted_at, upload_state, [entry_id+sort_order]",
  security: "id",
  meta: "key",
  sync_mutations:
    "id, entity_id, entity_type, status, next_retry_at, created_at, [entity_type+entity_id], [status+next_retry_at]",
  sync_conflicts: "id, entry_id, resolved_at, created_at",
  sync_state: "key",
  tags: "id, &name_lower, name, updated_at, deleted_at",
} as const;

/**
 * IndexedDB store index definitions for Dexie v6 (Phase 9 — Collaboration).
 *
 * Adds:
 * - `timelines`: cached personal + shared timeline metadata & last-known roles for offline switching.
 */
export const MEMORA_DB_SCHEMA_V6 = {
  entries:
    "id, entry_date, updated_at, created_at, sync_state, visibility, deleted_at, timeline_id, *tags",
  attachments:
    "id, entry_id, sort_order, created_at, deleted_at, upload_state, [entry_id+sort_order]",
  security: "id",
  meta: "key",
  sync_mutations:
    "id, entity_id, entity_type, status, next_retry_at, created_at, [entity_type+entity_id], [status+next_retry_at]",
  sync_conflicts: "id, entry_id, resolved_at, created_at",
  sync_state: "key",
  tags: "id, &name_lower, name, updated_at, deleted_at",
  timelines: "id, is_personal, role, access_revoked, updated_at",
} as const;
