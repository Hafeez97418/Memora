import type { EntityTable } from "dexie";
import { ensureDatabaseOpen, type MemoraDatabase } from "@/lib/db/database";
import { generateClientUuid } from "@/lib/db/entry-repository";
import {
  enqueueEntryMutationInTx,
  notifyLocalMutation,
} from "@/lib/sync/mutation-queue";
import { normalizeTagName } from "@/lib/validation/tags";
import type { LocalTagRecord, TagWithCount } from "./tag-types";

const MAX_TAG_LENGTH = 60;

export function validateTagNameInput(raw: string): string {
  const normalized = normalizeTagName(raw);
  if (!normalized) {
    throw new Error("Tag name cannot be empty.");
  }
  if (normalized.length > MAX_TAG_LENGTH) {
    throw new Error(`Tag name must be at most ${MAX_TAG_LENGTH} characters.`);
  }
  return normalized;
}

/**
 * Ensures every normalized tag name on an entry has a corresponding active
 * record in `db.tags` inside an active Dexie transaction.
 */
export async function ensureTagsExistInTx(
  tagsTable: EntityTable<LocalTagRecord, "id">,
  rawTags: string[] | undefined
): Promise<string[]> {
  if (!rawTags || rawTags.length === 0) return [];
  const now = new Date().toISOString();
  const uniqueNames: string[] = [];
  const seen = new Set<string>();

  for (const raw of rawTags) {
    const normalized = normalizeTagName(raw);
    if (!normalized || normalized.length > MAX_TAG_LENGTH || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    uniqueNames.push(normalized);

    const existing = await tagsTable
      .where("name_lower")
      .equals(normalized)
      .first();

    if (!existing) {
      await tagsTable.put({
        id: generateClientUuid(),
        name: normalized,
        name_lower: normalized,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      });
    } else if (existing.deleted_at !== null) {
      await tagsTable.update(existing.id, {
        name: normalized,
        deleted_at: null,
        updated_at: now,
      });
    }
  }

  return uniqueNames;
}

export async function listActiveTags(
  database?: MemoraDatabase
): Promise<LocalTagRecord[]> {
  const db = database ?? (await ensureDatabaseOpen());
  const rows = await db.tags.toArray();
  return rows
    .filter((tag) => tag.deleted_at === null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function listTagsWithCounts(
  database?: MemoraDatabase
): Promise<TagWithCount[]> {
  const db = database ?? (await ensureDatabaseOpen());
  const [allTags, allEntries] = await Promise.all([
    db.tags.toArray(),
    db.entries.toArray(),
  ]);

  const counts = new Map<string, number>();
  for (const entry of allEntries) {
    if (entry.deleted_at !== null || !entry.tags) continue;
    const seenOnEntry = new Set<string>();
    for (const raw of entry.tags) {
      const normalized = normalizeTagName(raw);
      if (!normalized || seenOnEntry.has(normalized)) continue;
      seenOnEntry.add(normalized);
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
    }
  }

  const activeTags = allTags.filter((t) => t.deleted_at === null);
  const byLower = new Map<string, TagWithCount>();

  for (const tag of activeTags) {
    byLower.set(tag.name_lower, {
      ...tag,
      entryCount: counts.get(tag.name_lower) ?? 0,
    });
  }

  return Array.from(byLower.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
}

/**
 * Creates a new local tag (or restores a previously deleted tag with the same name).
 * Prevents case-insensitive duplicates cleanly.
 */
export async function createLocalTag(
  rawName: string,
  database?: MemoraDatabase
): Promise<{ tag: LocalTagRecord; created: boolean }> {
  const normalized = validateTagNameInput(rawName);
  const db = database ?? (await ensureDatabaseOpen());
  const now = new Date().toISOString();

  return db.transaction("rw", db.tags, async () => {
    const existing = await db.tags
      .where("name_lower")
      .equals(normalized)
      .first();

    if (existing && existing.deleted_at === null) {
      throw new Error(`Tag “#${normalized}” already exists.`);
    }

    if (existing && existing.deleted_at !== null) {
      const restored: LocalTagRecord = {
        ...existing,
        name: normalized,
        deleted_at: null,
        updated_at: now,
      };
      await db.tags.put(restored);
      return { tag: restored, created: true };
    }

    const created: LocalTagRecord = {
      id: generateClientUuid(),
      name: normalized,
      name_lower: normalized,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    await db.tags.put(created);
    return { tag: created, created: true };
  });
}

/**
 * Atomically renames a tag across `db.tags` and every active entry referencing it,
 * enqueueing Phase 6 sync mutations for all affected entries so cloud `tags` and
 * `entry_tags` stay consistent.
 */
export async function renameLocalTag(
  tagId: string,
  newRawName: string,
  database?: MemoraDatabase
): Promise<{ tag: LocalTagRecord; updatedEntryCount: number }> {
  const nextName = validateTagNameInput(newRawName);
  const db = database ?? (await ensureDatabaseOpen());
  const now = new Date().toISOString();

  const result = await db.transaction(
    "rw",
    [db.tags, db.entries, db.sync_mutations],
    async () => {
      const target = await db.tags.get(tagId);
      if (!target || target.deleted_at !== null) {
        throw new Error("Tag not found.");
      }

      if (target.name_lower === nextName) {
        return { tag: target, updatedEntryCount: 0 };
      }

      const collision = await db.tags
        .where("name_lower")
        .equals(nextName)
        .first();
      if (collision && collision.id !== target.id && collision.deleted_at === null) {
        throw new Error(`Tag “#${nextName}” already exists.`);
      }

      // If a soft-deleted tag previously used the new name, remove its tombstone first
      if (collision && collision.id !== target.id && collision.deleted_at !== null) {
        await db.tags.delete(collision.id);
      }

      const oldLower = target.name_lower;
      const updatedTag: LocalTagRecord = {
        ...target,
        name: nextName,
        name_lower: nextName,
        updated_at: now,
      };
      await db.tags.put(updatedTag);

      const allEntries = await db.entries.toArray();
      let updatedEntryCount = 0;

      for (const entry of allEntries) {
        if (entry.deleted_at !== null || !entry.tags || entry.tags.length === 0) {
          continue;
        }
        const normalizedTags = entry.tags.map(normalizeTagName);
        if (!normalizedTags.includes(oldLower)) continue;

        const nextTags = Array.from(
          new Set(
            normalizedTags.map((t) => (t === oldLower ? nextName : t)).filter(Boolean)
          )
        );

        const nextEntry = {
          ...entry,
          tags: nextTags,
          updated_at: now,
          version: entry.version + 1,
          sync_state:
            entry.server_version != null
              ? ("pending_sync" as const)
              : ("saved_locally" as const),
        };
        await db.entries.put(nextEntry);
        await enqueueEntryMutationInTx(db.sync_mutations, {
          entry: nextEntry,
          operation: entry.server_version == null ? "create" : "update",
          baseVersion: entry.server_version ?? null,
        });
        updatedEntryCount += 1;
      }

      return { tag: updatedTag, updatedEntryCount };
    }
  );

  if (result.updatedEntryCount > 0) {
    notifyLocalMutation();
  }

  return result;
}

/**
 * Atomically soft-deletes a tag and detaches it from all active entries,
 * queueing Phase 6 entry mutations so cloud `entry_tags` synchronize cleanly.
 */
export async function deleteLocalTag(
  tagId: string,
  database?: MemoraDatabase
): Promise<{ updatedEntryCount: number }> {
  const db = database ?? (await ensureDatabaseOpen());
  const now = new Date().toISOString();

  const updatedEntryCount = await db.transaction(
    "rw",
    [db.tags, db.entries, db.sync_mutations],
    async () => {
      const target = await db.tags.get(tagId);
      if (!target || target.deleted_at !== null) {
        return 0;
      }

      await db.tags.update(target.id, {
        deleted_at: now,
        updated_at: now,
      });

      const oldLower = target.name_lower;
      const allEntries = await db.entries.toArray();
      let count = 0;

      for (const entry of allEntries) {
        if (entry.deleted_at !== null || !entry.tags || entry.tags.length === 0) {
          continue;
        }
        const normalizedTags = entry.tags.map(normalizeTagName);
        if (!normalizedTags.includes(oldLower)) continue;

        const nextTags = normalizedTags.filter((t) => t !== oldLower);
        const nextEntry = {
          ...entry,
          tags: nextTags,
          updated_at: now,
          version: entry.version + 1,
          sync_state:
            entry.server_version != null
              ? ("pending_sync" as const)
              : ("saved_locally" as const),
        };
        await db.entries.put(nextEntry);
        await enqueueEntryMutationInTx(db.sync_mutations, {
          entry: nextEntry,
          operation: entry.server_version == null ? "create" : "update",
          baseVersion: entry.server_version ?? null,
        });
        count += 1;
      }

      return count;
    }
  );

  if (updatedEntryCount > 0) {
    notifyLocalMutation();
  }

  return { updatedEntryCount };
}
