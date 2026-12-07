import Dexie, { type EntityTable } from "dexie";
import { v4 as uuidv4 } from "uuid";
import type {
  LocalEntryAttachment,
  LocalJournalEntry,
} from "@/lib/types/journal";
import type {
  SyncConflictRecord,
  SyncMutationRecord,
  SyncStateRecord,
} from "@/lib/sync/sync-types";
import {
  MEMORA_DB_NAME,
  MEMORA_DB_SCHEMA_V1,
  MEMORA_DB_SCHEMA_V2,
  MEMORA_DB_SCHEMA_V3,
  MEMORA_DB_SCHEMA_V4,
} from "./schema";

export type LockCredentialMode = "pin" | "passphrase";

export interface LocalLockRecord {
  id: "device_lock";
  enabled: boolean;
  mode: LockCredentialMode;
  salt: string;
  verifier: string;
  iterations: number;
  /** Minutes of inactivity before auto-locking (0 = manual lock only) */
  inactivity_timeout_minutes: number;
  /** Whether reloading the browser tab requires unlocking again */
  lock_on_reload: boolean;
  failed_attempts: number;
  locked_until: string | null;
  updated_at: string;
}

export interface LocalMetaRecord {
  key: string;
  value: unknown;
  updated_at: string;
}

export class MemoraDatabase extends Dexie {
  entries!: EntityTable<LocalJournalEntry, "id">;
  attachments!: EntityTable<LocalEntryAttachment, "id">;
  security!: EntityTable<LocalLockRecord, "id">;
  meta!: EntityTable<LocalMetaRecord, "key">;
  sync_mutations!: EntityTable<SyncMutationRecord, "id">;
  sync_conflicts!: EntityTable<SyncConflictRecord, "id">;
  sync_state!: EntityTable<SyncStateRecord, "key">;

  constructor() {
    super(MEMORA_DB_NAME);

    this.version(1).stores({
      entries: MEMORA_DB_SCHEMA_V1.entries,
      attachments: MEMORA_DB_SCHEMA_V1.attachments,
    });

    this.version(2)
      .stores({
        entries: MEMORA_DB_SCHEMA_V2.entries,
        attachments: MEMORA_DB_SCHEMA_V2.attachments,
        security: MEMORA_DB_SCHEMA_V2.security,
        meta: MEMORA_DB_SCHEMA_V2.meta,
      })
      .upgrade(async (tx) => {
        await tx
          .table<LocalJournalEntry, string>("entries")
          .toCollection()
          .modify((entry) => {
            if (entry.visibility !== "private" && entry.visibility !== "shared") {
              entry.visibility = "private";
            }
            if (entry.timeline_id === undefined) {
              entry.timeline_id = null;
            }
            if (entry.visibility === "private") {
              entry.timeline_id = null;
              entry.timeline_name = null;
            }
          });
      });

    this.version(3)
      .stores({
        entries: MEMORA_DB_SCHEMA_V3.entries,
        attachments: MEMORA_DB_SCHEMA_V3.attachments,
        security: MEMORA_DB_SCHEMA_V3.security,
        meta: MEMORA_DB_SCHEMA_V3.meta,
        sync_mutations: MEMORA_DB_SCHEMA_V3.sync_mutations,
        sync_conflicts: MEMORA_DB_SCHEMA_V3.sync_conflicts,
        sync_state: MEMORA_DB_SCHEMA_V3.sync_state,
      })
      .upgrade(async (tx) => {
        const entriesTable = tx.table<LocalJournalEntry, string>("entries");
        const mutationsTable = tx.table<SyncMutationRecord, string>(
          "sync_mutations"
        );
        const existingEntries = await entriesTable.toArray();
        const now = new Date().toISOString();

        for (const entry of existingEntries) {
          const nextServerVersion =
            entry.server_version !== undefined
              ? entry.server_version
              : entry.sync_state === "synced"
                ? entry.version
                : null;

          await entriesTable.update(entry.id, {
            server_version: nextServerVersion,
          });

          // Enqueue unsynced active local entries from Phase 3/4 for initial cloud sync
          if (entry.deleted_at === null && nextServerVersion === null) {
            await mutationsTable.put({
              id: uuidv4(),
              entity_type: "entry",
              entity_id: entry.id,
              operation: "create",
              payload: {
                timelineId: entry.timeline_id ?? null,
                title: entry.title,
                bodyMarkdown: entry.body_markdown,
                entryDate: entry.entry_date,
                locationName: entry.location_name ?? null,
                latitude: entry.latitude ?? null,
                longitude: entry.longitude ?? null,
                tags: entry.tags ?? [],
              },
              base_version: null,
              created_at: entry.created_at || now,
              updated_at: entry.updated_at || now,
              attempt_count: 0,
              last_attempt_at: null,
              next_retry_at: null,
              status: "pending",
              last_error: null,
            });
          }
        }
      });

    this.version(4)
      .stores({
        entries: MEMORA_DB_SCHEMA_V4.entries,
        attachments: MEMORA_DB_SCHEMA_V4.attachments,
        security: MEMORA_DB_SCHEMA_V4.security,
        meta: MEMORA_DB_SCHEMA_V4.meta,
        sync_mutations: MEMORA_DB_SCHEMA_V4.sync_mutations,
        sync_conflicts: MEMORA_DB_SCHEMA_V4.sync_conflicts,
        sync_state: MEMORA_DB_SCHEMA_V4.sync_state,
      })
      .upgrade(async (tx) => {
        await tx
          .table<LocalEntryAttachment, string>("attachments")
          .toCollection()
          .modify((att) => {
            if (att.deleted_at !== null) return;
            if (att.cloudinary_url) {
              att.upload_state = "uploaded";
              att.upload_error = null;
              att.upload_next_retry_at = null;
              return;
            }
            const hasLocalBlob =
              att.local_blob instanceof Blob && att.local_blob.size > 0;
            if (
              hasLocalBlob &&
              (!att.upload_state ||
                att.upload_state === "local_only" ||
                att.upload_state === "uploading")
            ) {
              att.upload_state = "pending_upload";
              att.upload_attempts = att.upload_attempts ?? 0;
              att.upload_next_retry_at = null;
              att.upload_error = null;
            }
          });
      });
  }
}

let dbInstance: MemoraDatabase | null = null;

export function isIndexedDBAvailable(): boolean {
  return (
    typeof window !== "undefined" && typeof window.indexedDB !== "undefined"
  );
}

/**
 * Returns the browser-scoped singleton Dexie instance.
 * Never touches IndexedDB during server-side rendering.
 */
export function getMemoraDb(): MemoraDatabase {
  if (!isIndexedDBAvailable()) {
    throw new Error(
      "IndexedDB is only available in the browser environment."
    );
  }

  if (!dbInstance) {
    dbInstance = new MemoraDatabase();
  }

  return dbInstance;
}

/**
 * Explicitly opens the local database and surfaces actionable errors
 * if browser storage is unavailable or blocked.
 */
export async function ensureDatabaseOpen(): Promise<MemoraDatabase> {
  const db = getMemoraDb();

  if (!db.isOpen()) {
    try {
      await db.open();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown IndexedDB error";
      throw new Error(`Could not open local Memora database: ${message}`);
    }
  }

  return db;
}
