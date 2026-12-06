import Dexie, { type EntityTable } from "dexie";
import type {
  LocalEntryAttachment,
  LocalJournalEntry,
} from "@/lib/types/journal";
import {
  MEMORA_DB_NAME,
  MEMORA_DB_SCHEMA_V1,
  MEMORA_DB_SCHEMA_V2,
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
        // Guarantee all pre-existing v1 entries receive safe private-by-default fields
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
