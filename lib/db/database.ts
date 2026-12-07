import Dexie, { type EntityTable } from "dexie";
import { v4 as uuidv4 } from "uuid";
import type {
  LocalEntryAttachment,
  LocalJournalEntry,
  LocalTimelineRecord,
} from "@/lib/types/journal";
import type {
  SyncConflictRecord,
  SyncMutationRecord,
  SyncStateRecord,
} from "@/lib/sync/sync-types";
import type { LocalTagRecord } from "@/lib/tags/tag-types";
import { normalizeTagName } from "@/lib/validation/tags";
import {
  MEMORA_DB_NAME,
  MEMORA_DB_SCHEMA_V1,
  MEMORA_DB_SCHEMA_V2,
  MEMORA_DB_SCHEMA_V3,
  MEMORA_DB_SCHEMA_V4,
  MEMORA_DB_SCHEMA_V5,
  MEMORA_DB_SCHEMA_V6,
} from "./schema";

export const DEFAULT_LOCAL_STORAGE_SCOPE = "local";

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
  tags!: EntityTable<LocalTagRecord, "id">;
  timelines!: EntityTable<LocalTimelineRecord, "id">;

  constructor(databaseName: string = MEMORA_DB_NAME) {
    super(databaseName);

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

    this.version(5)
      .stores({
        entries: MEMORA_DB_SCHEMA_V5.entries,
        attachments: MEMORA_DB_SCHEMA_V5.attachments,
        security: MEMORA_DB_SCHEMA_V5.security,
        meta: MEMORA_DB_SCHEMA_V5.meta,
        sync_mutations: MEMORA_DB_SCHEMA_V5.sync_mutations,
        sync_conflicts: MEMORA_DB_SCHEMA_V5.sync_conflicts,
        sync_state: MEMORA_DB_SCHEMA_V5.sync_state,
        tags: MEMORA_DB_SCHEMA_V5.tags,
      })
      .upgrade(async (tx) => {
        const entriesTable = tx.table<LocalJournalEntry, string>("entries");
        const tagsTable = tx.table<LocalTagRecord, string>("tags");
        const existingEntries = await entriesTable.toArray();
        const seen = new Set<string>();
        const now = new Date().toISOString();

        for (const entry of existingEntries) {
          if (entry.deleted_at !== null || !Array.isArray(entry.tags)) continue;
          for (const raw of entry.tags) {
            const normalized = normalizeTagName(raw);
            if (!normalized || seen.has(normalized)) continue;
            seen.add(normalized);
            await tagsTable.put({
              id: uuidv4(),
              name: normalized,
              name_lower: normalized,
              created_at: entry.created_at || now,
              updated_at: now,
              deleted_at: null,
            });
          }
        }
      });

    this.version(6).stores({
      entries: MEMORA_DB_SCHEMA_V6.entries,
      attachments: MEMORA_DB_SCHEMA_V6.attachments,
      security: MEMORA_DB_SCHEMA_V6.security,
      meta: MEMORA_DB_SCHEMA_V6.meta,
      sync_mutations: MEMORA_DB_SCHEMA_V6.sync_mutations,
      sync_conflicts: MEMORA_DB_SCHEMA_V6.sync_conflicts,
      sync_state: MEMORA_DB_SCHEMA_V6.sync_state,
      tags: MEMORA_DB_SCHEMA_V6.tags,
      timelines: MEMORA_DB_SCHEMA_V6.timelines,
    });
  }
}

/**
 * Deterministic 64-bit hex fingerprint (dual 32-bit FNV-1a passes) so each user
 * gets a collision-resistant, opaque IndexedDB scope key synchronously without
 * exposing raw email addresses in database names.
 */
function fingerprintIdentity(identity: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < identity.length; i += 1) {
    const c = identity.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i + 1) * 31);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `u_${part1}${part2}`;
}

/**
 * Derives an isolated local storage scope for an account.
 * Unauthenticated local-only usage stays on `"local"` (`memora_local_db`),
 * while each authenticated account gets its own dedicated IndexedDB database
 * (`memora_local_db__u_<fingerprint>`).
 */
export function deriveAccountStorageScope(
  user: { id?: string | null; email?: string | null } | null | undefined
): string {
  if (!user) return DEFAULT_LOCAL_STORAGE_SCOPE;
  const normalizedEmail = user.email?.trim().toLowerCase();
  const identity = normalizedEmail || user.id?.trim() || "";
  if (!identity) return DEFAULT_LOCAL_STORAGE_SCOPE;
  return fingerprintIdentity(identity);
}

export function getMemoraDbNameForScope(scope: string): string {
  if (!scope || scope === DEFAULT_LOCAL_STORAGE_SCOPE) {
    return MEMORA_DB_NAME;
  }
  const safe = scope.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${MEMORA_DB_NAME}__${safe}`;
}

let activeStorageScope: string = DEFAULT_LOCAL_STORAGE_SCOPE;
const dbInstancesByScope = new Map<string, MemoraDatabase>();
const scopeListeners = new Set<() => void>();

export function getActiveStorageScope(): string {
  return activeStorageScope;
}

export function subscribeToStorageScope(listener: () => void): () => void {
  scopeListeners.add(listener);
  return () => {
    scopeListeners.delete(listener);
  };
}

/**
 * Switches the active IndexedDB storage scope (e.g., on sign-in, account switch, or sign-out).
 * Closes the previous account's Dexie handle without deleting its data so each account's
 * local drafts remain isolated and intact if that user signs back in later.
 */
export function setActiveStorageScope(nextScope: string): boolean {
  const normalized = nextScope || DEFAULT_LOCAL_STORAGE_SCOPE;
  if (normalized === activeStorageScope) {
    return false;
  }

  const previousInstance = dbInstancesByScope.get(activeStorageScope);
  if (previousInstance && previousInstance.isOpen()) {
    previousInstance.close();
  }

  activeStorageScope = normalized;

  for (const listener of scopeListeners) {
    try {
      listener();
    } catch {
      // Never let a subscriber break scope transitions
    }
  }

  return true;
}

export function isIndexedDBAvailable(): boolean {
  return (
    typeof window !== "undefined" && typeof window.indexedDB !== "undefined"
  );
}

/**
 * Returns the browser-scoped Dexie instance for the active account storage scope
 * (or an explicit `scope` override). Never touches IndexedDB during SSR.
 */
export function getMemoraDb(scope?: string): MemoraDatabase {
  if (!isIndexedDBAvailable()) {
    throw new Error(
      "IndexedDB is only available in the browser environment."
    );
  }

  const targetScope = scope ?? activeStorageScope;
  let instance = dbInstancesByScope.get(targetScope);
  if (!instance) {
    instance = new MemoraDatabase(getMemoraDbNameForScope(targetScope));
    dbInstancesByScope.set(targetScope, instance);
  }

  return instance;
}

/**
 * Explicitly opens the active scoped local database and surfaces actionable errors
 * if browser storage is unavailable or blocked.
 */
export async function ensureDatabaseOpen(
  scope?: string
): Promise<MemoraDatabase> {
  const db = getMemoraDb(scope);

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
