import Dexie, { type EntityTable } from "dexie";
import type {
  LocalEntryAttachment,
  LocalJournalEntry,
} from "@/lib/types/journal";
import {
  MEMORA_DB_NAME,
  MEMORA_DB_SCHEMA_V1,
  MEMORA_DB_VERSION,
} from "./schema";

export class MemoraDatabase extends Dexie {
  entries!: EntityTable<LocalJournalEntry, "id">;
  attachments!: EntityTable<LocalEntryAttachment, "id">;

  constructor() {
    super(MEMORA_DB_NAME);

    this.version(MEMORA_DB_VERSION).stores({
      entries: MEMORA_DB_SCHEMA_V1.entries,
      attachments: MEMORA_DB_SCHEMA_V1.attachments,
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
