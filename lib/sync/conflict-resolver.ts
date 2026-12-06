import { v4 as uuidv4 } from "uuid";
import { ensureDatabaseOpen, type MemoraDatabase } from "@/lib/db/database";
import type { LocalJournalEntry } from "@/lib/types/journal";
import type {
  SyncConflictRecord,
  SyncConflictType,
  SyncEntrySnapshot,
  SyncMutationRecord,
  SyncServerEntryPayload,
} from "@/lib/sync/sync-types";
import {
  enqueueEntryMutationInTx,
  notifyLocalMutation,
} from "@/lib/sync/mutation-queue";
import { markdownToTiptapJson } from "@/lib/utils/markdown";

export type ConflictResolutionChoice = "keep_local" | "keep_cloud" | "merge";

export interface MergedConflictPayload {
  title: string;
  bodyMarkdown: string;
  entryDate?: string;
  tags?: string[];
}

export function classifyConflictType(
  localDeletedAt: string | null,
  cloudDeletedAt: string | null
): SyncConflictType {
  if (localDeletedAt && !cloudDeletedAt) {
    return "local_delete_cloud_edit";
  }
  if (!localDeletedAt && cloudDeletedAt) {
    return "local_edit_cloud_delete";
  }
  return "edit_edit";
}

export function localEntryToSnapshot(
  entry: LocalJournalEntry
): SyncEntrySnapshot {
  return {
    title: entry.title,
    body_markdown: entry.body_markdown,
    body_json: entry.body_json,
    entry_date: entry.entry_date,
    location_name: entry.location_name ?? null,
    latitude: entry.latitude ?? null,
    longitude: entry.longitude ?? null,
    tags: entry.tags ?? [],
    timeline_id: entry.timeline_id ?? null,
    version: entry.version,
    updated_at: entry.updated_at,
    deleted_at: entry.deleted_at,
  };
}

export function serverEntryToSnapshot(
  cloud: SyncServerEntryPayload
): SyncEntrySnapshot {
  return {
    title: cloud.title,
    body_markdown: cloud.bodyMarkdown,
    entry_date: cloud.entryDate,
    location_name: cloud.locationName,
    latitude: cloud.latitude,
    longitude: cloud.longitude,
    tags: cloud.tags ?? [],
    timeline_id: cloud.isPersonal ? null : cloud.timelineId,
    version: cloud.version,
    updated_at: cloud.updatedAt,
    deleted_at: cloud.deletedAt,
  };
}

/**
 * Records or updates an unresolved conflict during Push inside an active Dexie rw transaction.
 * Preserves both local and cloud snapshots without overwriting local text.
 */
export async function createConflictFromPushInTx(
  db: MemoraDatabase,
  params: {
    localEntry: LocalJournalEntry;
    cloudEntry: SyncServerEntryPayload;
    mutation: SyncMutationRecord;
  }
): Promise<SyncConflictRecord> {
  const { localEntry, cloudEntry, mutation } = params;
  const now = new Date().toISOString();

  const localSnapshot = localEntryToSnapshot(localEntry);
  const cloudSnapshot = serverEntryToSnapshot(cloudEntry);
  const conflictType = classifyConflictType(
    localSnapshot.deleted_at,
    cloudSnapshot.deleted_at
  );

  const existingConflicts = await db.sync_conflicts
    .where("entry_id")
    .equals(localEntry.id)
    .toArray();
  const unresolved = existingConflicts.find((c) => c.resolved_at === null);

  const conflictRecord: SyncConflictRecord = unresolved
    ? {
        ...unresolved,
        mutation_id: mutation.id,
        conflict_type: conflictType,
        local_snapshot: localSnapshot,
        cloud_snapshot: cloudSnapshot,
      }
    : {
        id: uuidv4(),
        entry_id: localEntry.id,
        mutation_id: mutation.id,
        conflict_type: conflictType,
        local_snapshot: localSnapshot,
        cloud_snapshot: cloudSnapshot,
        created_at: now,
        resolved_at: null,
      };

  await db.sync_conflicts.put(conflictRecord);

  await db.sync_mutations.update(mutation.id, {
    status: "conflict",
    next_retry_at: null,
    last_error: "Entry was modified on another device.",
    updated_at: now,
  });

  await db.entries.update(localEntry.id, {
    sync_state: "conflict",
  });

  return conflictRecord;
}

/**
 * Records or updates an unresolved conflict during Pull when an incoming cloud change
 * collides with unsynced local mutations. Never overwrites local unsynced edits.
 */
export async function createConflictFromPullInTx(
  db: MemoraDatabase,
  params: {
    localEntry: LocalJournalEntry;
    cloudEntry: SyncServerEntryPayload;
    activeMutations: SyncMutationRecord[];
  }
): Promise<SyncConflictRecord> {
  const { localEntry, cloudEntry, activeMutations } = params;
  const now = new Date().toISOString();

  const localSnapshot = localEntryToSnapshot(localEntry);
  const cloudSnapshot = serverEntryToSnapshot(cloudEntry);
  const conflictType = classifyConflictType(
    localSnapshot.deleted_at,
    cloudSnapshot.deleted_at
  );

  const primaryMutation = activeMutations[0] ?? null;

  const existingConflicts = await db.sync_conflicts
    .where("entry_id")
    .equals(localEntry.id)
    .toArray();
  const unresolved = existingConflicts.find((c) => c.resolved_at === null);

  const conflictRecord: SyncConflictRecord = unresolved
    ? {
        ...unresolved,
        mutation_id: primaryMutation?.id ?? unresolved.mutation_id,
        conflict_type: conflictType,
        local_snapshot: localSnapshot,
        cloud_snapshot: cloudSnapshot,
      }
    : {
        id: uuidv4(),
        entry_id: localEntry.id,
        mutation_id: primaryMutation?.id ?? null,
        conflict_type: conflictType,
        local_snapshot: localSnapshot,
        cloud_snapshot: cloudSnapshot,
        created_at: now,
        resolved_at: null,
      };

  await db.sync_conflicts.put(conflictRecord);

  for (const m of activeMutations) {
    await db.sync_mutations.update(m.id, {
      status: "conflict",
      next_retry_at: null,
      last_error: "Entry was modified on another device.",
      updated_at: now,
    });
  }

  await db.entries.update(localEntry.id, {
    sync_state: "conflict",
  });

  return conflictRecord;
}

export async function listUnresolvedConflicts(
  db?: MemoraDatabase
): Promise<SyncConflictRecord[]> {
  const database = db ?? (await ensureDatabaseOpen());
  const all = await database.sync_conflicts.toArray();
  return all
    .filter((c) => c.resolved_at === null)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getUnresolvedConflictForEntry(
  entryId: string,
  db?: MemoraDatabase
): Promise<SyncConflictRecord | undefined> {
  const database = db ?? (await ensureDatabaseOpen());
  const matches = await database.sync_conflicts
    .where("entry_id")
    .equals(entryId)
    .toArray();
  return matches.find((c) => c.resolved_at === null);
}

/**
 * Resolves a stored sync conflict explicitly according to user choice:
 * - `keep_local`: rebases local content onto cloud version and enqueues a clean push
 * - `keep_cloud`: replaces local entry with cloud snapshot and clears conflicting mutations (no push loop)
 * - `merge`: saves user-merged title/body, rebases onto cloud version, and enqueues a clean push
 */
export async function resolveConflict(
  conflictId: string,
  choice: ConflictResolutionChoice,
  merged?: MergedConflictPayload,
  db?: MemoraDatabase
): Promise<{
  conflict: SyncConflictRecord;
  entry: LocalJournalEntry | null;
  requiresSync: boolean;
}> {
  const database = db ?? (await ensureDatabaseOpen());
  const now = new Date().toISOString();

  const result = await database.transaction(
    "rw",
    [
      database.entries,
      database.attachments,
      database.sync_mutations,
      database.sync_conflicts,
    ],
    async () => {
      const conflict = await database.sync_conflicts.get(conflictId);
      if (!conflict) {
        throw new Error("Sync conflict not found.");
      }

      const existingMutations = await database.sync_mutations
        .where("[entity_type+entity_id]")
        .equals(["entry", conflict.entry_id])
        .toArray();

      // Clear all superseded mutations for this entry (including any stale in-flight
      // mutation whose HTTP response will now be ignored by push-mutations.ts)
      if (existingMutations.length > 0) {
        await database.sync_mutations.bulkDelete(
          existingMutations.map((m) => m.id)
        );
      }

      const existingEntry = await database.entries.get(conflict.entry_id);
      const cloud = conflict.cloud_snapshot;
      const local = conflict.local_snapshot;

      const resolvedConflict: SyncConflictRecord = {
        ...conflict,
        resolved_at: now,
      };
      await database.sync_conflicts.put(resolvedConflict);

      if (choice === "keep_cloud") {
        if (cloud.deleted_at !== null) {
          // Cloud deleted this entry — accept deletion locally without enqueueing any push
          if (existingEntry) {
            const tombstoned: LocalJournalEntry = {
              ...existingEntry,
              deleted_at: cloud.deleted_at,
              version: cloud.version,
              server_version: cloud.version,
              updated_at: cloud.updated_at,
              sync_state: "synced",
            };
            await database.entries.put(tombstoned);
            return {
              conflict: resolvedConflict,
              entry: tombstoned,
              requiresSync: false,
            };
          }
          return {
            conflict: resolvedConflict,
            entry: null,
            requiresSync: false,
          };
        }

        const nextEntry: LocalJournalEntry = {
          id: conflict.entry_id,
          title: cloud.title,
          body_markdown: cloud.body_markdown,
          body_json: markdownToTiptapJson(cloud.body_markdown),
          entry_date: cloud.entry_date,
          created_at: existingEntry?.created_at ?? cloud.updated_at,
          updated_at: cloud.updated_at,
          location_name: cloud.location_name,
          latitude: cloud.latitude,
          longitude: cloud.longitude,
          version: cloud.version,
          server_version: cloud.version,
          deleted_at: null,
          sync_state: "synced",
          tags: cloud.tags ?? [],
          visibility: cloud.timeline_id ? "shared" : "private",
          timeline_id: cloud.timeline_id,
          timeline_name: existingEntry?.timeline_name ?? null,
        };

        await database.entries.put(nextEntry);
        return {
          conflict: resolvedConflict,
          entry: nextEntry,
          requiresSync: false,
        };
      }

      if (choice === "keep_local") {
        // Local wanted to delete while cloud was edited
        if (local.deleted_at !== null) {
          const baseEntry: LocalJournalEntry = existingEntry
            ? {
                ...existingEntry,
                deleted_at: local.deleted_at,
                server_version: cloud.version,
                version: Math.max(existingEntry.version, cloud.version) + 1,
                updated_at: now,
                sync_state: "pending_sync",
              }
            : {
                id: conflict.entry_id,
                title: local.title,
                body_markdown: local.body_markdown,
                body_json:
                  local.body_json ?? markdownToTiptapJson(local.body_markdown),
                entry_date: local.entry_date,
                created_at: now,
                updated_at: now,
                location_name: local.location_name,
                latitude: local.latitude,
                longitude: local.longitude,
                version: cloud.version + 1,
                server_version: cloud.version,
                deleted_at: local.deleted_at,
                sync_state: "pending_sync",
                tags: local.tags ?? [],
                visibility: local.timeline_id ? "shared" : "private",
                timeline_id: local.timeline_id,
                timeline_name: null,
              };

          await database.entries.put(baseEntry);
          await enqueueEntryMutationInTx(database.sync_mutations, {
            entry: baseEntry,
            operation: "delete",
            baseVersion: cloud.version,
          });
          return {
            conflict: resolvedConflict,
            entry: baseEntry,
            requiresSync: true,
          };
        }

        // Keep local edits and push as an update rebased on cloud.version
        const keptEntry: LocalJournalEntry = {
          id: conflict.entry_id,
          title: existingEntry?.title ?? local.title,
          body_markdown: existingEntry?.body_markdown ?? local.body_markdown,
          body_json:
            existingEntry?.body_json ??
            local.body_json ??
            markdownToTiptapJson(local.body_markdown),
          entry_date: existingEntry?.entry_date ?? local.entry_date,
          created_at: existingEntry?.created_at ?? local.updated_at,
          updated_at: now,
          location_name: existingEntry?.location_name ?? local.location_name,
          latitude: existingEntry?.latitude ?? local.latitude,
          longitude: existingEntry?.longitude ?? local.longitude,
          version: Math.max(existingEntry?.version ?? 1, cloud.version) + 1,
          server_version: cloud.version,
          deleted_at: null,
          sync_state: "pending_sync",
          tags: existingEntry?.tags ?? local.tags ?? [],
          visibility:
            existingEntry?.visibility ??
            (cloud.timeline_id ? "shared" : "private"),
          timeline_id: existingEntry?.timeline_id ?? cloud.timeline_id,
          timeline_name: existingEntry?.timeline_name ?? null,
        };

        await database.entries.put(keptEntry);
        await enqueueEntryMutationInTx(database.sync_mutations, {
          entry: keptEntry,
          operation: "update",
          baseVersion: cloud.version,
        });
        return {
          conflict: resolvedConflict,
          entry: keptEntry,
          requiresSync: true,
        };
      }

      // choice === "merge"
      const mergedTitle = merged?.title ?? existingEntry?.title ?? local.title;
      const mergedBody =
        merged?.bodyMarkdown ??
        existingEntry?.body_markdown ??
        local.body_markdown;
      const mergedDate =
        merged?.entryDate ?? existingEntry?.entry_date ?? local.entry_date;
      const mergedTags =
        merged?.tags ??
        Array.from(
          new Set([...(local.tags ?? []), ...(cloud.tags ?? [])])
        );

      const mergedEntry: LocalJournalEntry = {
        id: conflict.entry_id,
        title: mergedTitle,
        body_markdown: mergedBody,
        body_json: markdownToTiptapJson(mergedBody),
        entry_date: mergedDate,
        created_at: existingEntry?.created_at ?? local.updated_at,
        updated_at: now,
        location_name:
          existingEntry?.location_name ??
          local.location_name ??
          cloud.location_name,
        latitude: existingEntry?.latitude ?? local.latitude ?? cloud.latitude,
        longitude:
          existingEntry?.longitude ?? local.longitude ?? cloud.longitude,
        version: Math.max(existingEntry?.version ?? 1, cloud.version) + 1,
        server_version: cloud.version,
        deleted_at: null,
        sync_state: "pending_sync",
        tags: mergedTags,
        visibility:
          existingEntry?.visibility ??
          (cloud.timeline_id ? "shared" : "private"),
        timeline_id: existingEntry?.timeline_id ?? cloud.timeline_id,
        timeline_name: existingEntry?.timeline_name ?? null,
      };

      await database.entries.put(mergedEntry);
      await enqueueEntryMutationInTx(database.sync_mutations, {
        entry: mergedEntry,
        operation: "update",
        baseVersion: cloud.version,
      });

      return {
        conflict: resolvedConflict,
        entry: mergedEntry,
        requiresSync: true,
      };
    }
  );

  if (result.requiresSync) {
    notifyLocalMutation();
  }

  return result;
}
