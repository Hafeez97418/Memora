import type { EntityTable } from "dexie";
import { v4 as uuidv4 } from "uuid";
import type {
  LocalEntryAttachment,
  LocalJournalEntry,
} from "@/lib/types/journal";
import type {
  SyncMutationRecord,
  SyncMutationStatus,
} from "@/lib/sync/sync-types";
import { ensureDatabaseOpen, type MemoraDatabase } from "@/lib/db/database";

export const STALE_PROCESSING_MS = 60_000;

type MutationListener = () => void;
const mutationListeners = new Set<MutationListener>();

export function subscribeToLocalMutations(listener: MutationListener): () => void {
  mutationListeners.add(listener);
  return () => {
    mutationListeners.delete(listener);
  };
}

export function notifyLocalMutation(): void {
  for (const listener of mutationListeners) {
    try {
      listener();
    } catch {
      // Never let a listener failure affect local persistence
    }
  }
}

export function buildEntrySyncPayload(
  entry: LocalJournalEntry
): Record<string, unknown> {
  return {
    timelineId: entry.timeline_id ?? null,
    title: entry.title,
    bodyMarkdown: entry.body_markdown,
    entryDate: entry.entry_date,
    locationName: entry.location_name ?? null,
    latitude: entry.latitude ?? null,
    longitude: entry.longitude ?? null,
    tags: entry.tags ?? [],
  };
}

export function buildAttachmentSyncPayload(
  attachment: LocalEntryAttachment
): Record<string, unknown> {
  return {
    entryId: attachment.entry_id,
    cloudinaryPublicId: attachment.cloudinary_public_id ?? null,
    cloudinarySecureUrl: attachment.cloudinary_url ?? null,
    mimeType: attachment.mime_type,
    width: attachment.width,
    height: attachment.height,
    fileSizeBytes: attachment.file_size_bytes,
    sortOrder: attachment.sort_order,
  };
}

/**
 * Enqueues or safely coalesces an entry mutation INSIDE an active Dexie transaction
 * so local entry writes and mutation queue writes are strictly atomic.
 */
export async function enqueueEntryMutationInTx(
  mutationsTable: EntityTable<SyncMutationRecord, "id">,
  params: {
    entry: LocalJournalEntry;
    operation: "create" | "update" | "delete";
    baseVersion: number | null;
  }
): Promise<SyncMutationRecord | null> {
  const { entry, operation, baseVersion } = params;
  const now = new Date().toISOString();

  const existingForEntity = await mutationsTable
    .where("[entity_type+entity_id]")
    .equals(["entry", entry.id])
    .toArray();

  // Only coalesce against mutations that are NOT currently in-flight ("processing")
  const pendingOrFailed = existingForEntity.filter(
    (m) => m.status === "pending" || m.status === "failed"
  );
  const hasProcessing = existingForEntity.some(
    (m) => m.status === "processing"
  );

  if (operation === "delete") {
    const pendingCreate = pendingOrFailed.find((m) => m.operation === "create");

    // If this entry was created locally and NEVER synced (and not mid-flight),
    // safely cancel its pending create mutation instead of sending a dead tombstone.
    if (pendingCreate && baseVersion === null && !hasProcessing) {
      await mutationsTable.bulkDelete(pendingOrFailed.map((m) => m.id));
      return null;
    }

    // Replace any pending/failed update mutations with a single delete tombstone
    if (pendingOrFailed.length > 0) {
      await mutationsTable.bulkDelete(pendingOrFailed.map((m) => m.id));
    }

    const deleteMutation: SyncMutationRecord = {
      id: uuidv4(),
      entity_type: "entry",
      entity_id: entry.id,
      operation: "delete",
      payload: {
        timelineId: entry.timeline_id ?? null,
        deletedAt: entry.deleted_at ?? now,
      },
      base_version: baseVersion ?? (hasProcessing ? 1 : null),
      created_at: now,
      updated_at: now,
      attempt_count: 0,
      last_attempt_at: null,
      next_retry_at: null,
      status: "pending",
      last_error: null,
    };

    await mutationsTable.put(deleteMutation);
    return deleteMutation;
  }

  const nextPayload = buildEntrySyncPayload(entry);

  // Coalesce update into an existing pending/failed create or update mutation
  const coalescable = pendingOrFailed.find(
    (m) => m.operation === "create" || m.operation === "update"
  );

  if (coalescable) {
    const updatedMutation: SyncMutationRecord = {
      ...coalescable,
      payload: nextPayload,
      updated_at: now,
      // Reset failed backoff when user makes a fresh edit so it retries cleanly
      status: "pending",
      next_retry_at: null,
      last_error: null,
    };
    await mutationsTable.put(updatedMutation);
    return updatedMutation;
  }

  // Otherwise insert a brand-new pending mutation (including when an older one is processing)
  const effectiveOp =
    operation === "create" || (baseVersion === null && !hasProcessing)
      ? "create"
      : "update";

  const record: SyncMutationRecord = {
    id: uuidv4(),
    entity_type: "entry",
    entity_id: entry.id,
    operation: effectiveOp,
    payload: nextPayload,
    base_version: effectiveOp === "create" ? null : baseVersion,
    created_at: now,
    updated_at: now,
    attempt_count: 0,
    last_attempt_at: null,
    next_retry_at: null,
    status: "pending",
    last_error: null,
  };

  await mutationsTable.put(record);
  return record;
}

/**
 * Enqueues or coalesces an attachment metadata mutation INSIDE an active Dexie transaction.
 * Never includes local image Blob binaries or thumbnail data URLs.
 */
export async function enqueueAttachmentMutationInTx(
  mutationsTable: EntityTable<SyncMutationRecord, "id">,
  params: {
    attachment: LocalEntryAttachment;
    operation: "create" | "update" | "delete";
  }
): Promise<SyncMutationRecord | null> {
  const { attachment, operation } = params;
  const now = new Date().toISOString();

  const existingForEntity = await mutationsTable
    .where("[entity_type+entity_id]")
    .equals(["attachment", attachment.id])
    .toArray();

  const pendingOrFailed = existingForEntity.filter(
    (m) => m.status === "pending" || m.status === "failed"
  );
  const hasProcessing = existingForEntity.some(
    (m) => m.status === "processing"
  );

  if (operation === "delete") {
    const pendingCreate = pendingOrFailed.find((m) => m.operation === "create");
    if (
      pendingCreate &&
      !attachment.server_synced &&
      !attachment.cloudinary_public_id &&
      !hasProcessing
    ) {
      await mutationsTable.bulkDelete(pendingOrFailed.map((m) => m.id));
      return null;
    }

    if (pendingOrFailed.length > 0) {
      await mutationsTable.bulkDelete(pendingOrFailed.map((m) => m.id));
    }

    const deleteMutation: SyncMutationRecord = {
      id: uuidv4(),
      entity_type: "attachment",
      entity_id: attachment.id,
      operation: "delete",
      payload: {
        entryId: attachment.entry_id,
        deletedAt: attachment.deleted_at ?? now,
      },
      base_version: null,
      created_at: now,
      updated_at: now,
      attempt_count: 0,
      last_attempt_at: null,
      next_retry_at: null,
      status: "pending",
      last_error: null,
    };
    await mutationsTable.put(deleteMutation);
    return deleteMutation;
  }

  const nextPayload = buildAttachmentSyncPayload(attachment);
  const coalescable = pendingOrFailed.find(
    (m) => m.operation === "create" || m.operation === "update"
  );

  if (coalescable) {
    const updated: SyncMutationRecord = {
      ...coalescable,
      payload: nextPayload,
      updated_at: now,
      status: "pending",
      next_retry_at: null,
      last_error: null,
    };
    await mutationsTable.put(updated);
    return updated;
  }

  const record: SyncMutationRecord = {
    id: uuidv4(),
    entity_type: "attachment",
    entity_id: attachment.id,
    operation: attachment.server_synced ? "update" : "create",
    payload: nextPayload,
    base_version: null,
    created_at: now,
    updated_at: now,
    attempt_count: 0,
    last_attempt_at: null,
    next_retry_at: null,
    status: "pending",
    last_error: null,
  };

  await mutationsTable.put(record);
  return record;
}

/**
 * Recovers mutations stuck in `processing` after a tab crash or interrupted session.
 */
export async function recoverStaleProcessingMutations(
  db?: MemoraDatabase,
  staleThresholdMs = STALE_PROCESSING_MS
): Promise<number> {
  const database = db ?? (await ensureDatabaseOpen());
  const cutoffIso = new Date(Date.now() - staleThresholdMs).toISOString();

  return database.transaction("rw", database.sync_mutations, async () => {
    const processing = await database.sync_mutations
      .where("status")
      .equals("processing")
      .toArray();

    let recovered = 0;
    for (const item of processing) {
      const refTime = item.last_attempt_at ?? item.updated_at;
      if (refTime <= cutoffIso) {
        await database.sync_mutations.update(item.id, {
          status: "pending",
          next_retry_at: null,
          updated_at: new Date().toISOString(),
        });
        recovered += 1;
      }
    }
    return recovered;
  });
}

/**
 * Claims up to `limit` ready pending mutations in FIFO order (entries before attachments
 * so parent entries exist on the server before attachment metadata is pushed).
 */
export async function claimPendingMutations(
  limit: number,
  db?: MemoraDatabase
): Promise<SyncMutationRecord[]> {
  const database = db ?? (await ensureDatabaseOpen());
  const nowIso = new Date().toISOString();

  return database.transaction(
    "rw",
    [database.sync_mutations, database.entries],
    async () => {
      const allMutations = await database.sync_mutations.toArray();
      const inFlightEntities = new Set<string>();
      const allPending: SyncMutationRecord[] = [];
      for (const m of allMutations) {
        if (m.status === "processing") {
          inFlightEntities.add(`${m.entity_type}:${m.entity_id}`);
        } else if (m.status === "pending") {
          allPending.push(m);
        }
      }

      const sortedReady = allPending
        .filter((m) => !m.next_retry_at || m.next_retry_at <= nowIso)
        .sort((a, b) => {
          // Ensure parent entry creates/updates run before attachment metadata mutations
          if (a.entity_type !== b.entity_type) {
            return a.entity_type === "entry" ? -1 : 1;
          }
          return a.created_at.localeCompare(b.created_at);
        });

      // Enforce at-most-one in-flight mutation per entity to prevent self-racing updates
      const ready: SyncMutationRecord[] = [];
      for (const item of sortedReady) {
        if (ready.length >= limit) break;
        const entityKey = `${item.entity_type}:${item.entity_id}`;
        if (inFlightEntities.has(entityKey)) continue;
        inFlightEntities.add(entityKey);
        ready.push(item);
      }

      const claimed: SyncMutationRecord[] = [];
      for (const item of ready) {
        const updated: SyncMutationRecord = {
          ...item,
          status: "processing",
          attempt_count: item.attempt_count + 1,
          last_attempt_at: nowIso,
          updated_at: nowIso,
        };
        await database.sync_mutations.put(updated);
        claimed.push(updated);

        if (item.entity_type === "entry") {
          const entry = await database.entries.get(item.entity_id);
          if (entry && entry.deleted_at === null) {
            await database.entries.update(item.entity_id, {
              sync_state: "syncing",
            });
          }
        }
      }

      return claimed;
    }
  );
}

export async function retryAllFailedMutations(
  db?: MemoraDatabase
): Promise<number> {
  const database = db ?? (await ensureDatabaseOpen());
  const nowIso = new Date().toISOString();

  return database.transaction(
    "rw",
    [database.sync_mutations, database.entries],
    async () => {
      const candidates = await database.sync_mutations
        .where("status")
        .anyOf(["failed", "pending"])
        .toArray();

      let count = 0;
      for (const item of candidates) {
        if (item.status === "failed" || item.next_retry_at !== null) {
          await database.sync_mutations.update(item.id, {
            status: "pending",
            attempt_count: 0,
            next_retry_at: null,
            last_error: null,
            updated_at: nowIso,
          });
          if (item.entity_type === "entry") {
            const entry = await database.entries.get(item.entity_id);
            if (entry && entry.deleted_at === null) {
              await database.entries.update(item.entity_id, {
                sync_state: "pending_sync",
              });
            }
          }
          count += 1;
        }
      }

      return count;
    }
  );
}

export async function countMutationsByStatus(
  db?: MemoraDatabase
): Promise<Record<SyncMutationStatus, number>> {
  const database = db ?? (await ensureDatabaseOpen());
  const all = await database.sync_mutations.toArray();
  const counts: Record<SyncMutationStatus, number> = {
    pending: 0,
    processing: 0,
    failed: 0,
    conflict: 0,
  };
  for (const item of all) {
    counts[item.status] += 1;
  }
  return counts;
}
