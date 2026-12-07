import type { JSONContent } from "@tiptap/react";
import { format } from "date-fns";
import { v4 as uuidv4 } from "uuid";
import type {
  EntryVisibility,
  JournalEntry,
  LocalEntryAttachment,
  LocalJournalEntry,
} from "@/lib/types/journal";
import {
  EMPTY_TIPTAP_DOC,
  markdownToPlainExcerpt,
  tiptapJsonToMarkdown,
} from "@/lib/utils/markdown";
import {
  enqueueEntryMutationInTx,
  notifyLocalMutation,
} from "@/lib/sync/mutation-queue";
import { buildCloudinaryDeliveryUrl } from "@/lib/cloudinary/delivery";
import { ensureTagsExistInTx } from "@/lib/tags/tag-repository";
import { normalizeTagName } from "@/lib/validation/tags";
import { ensureDatabaseOpen, type MemoraDatabase } from "./database";

export interface CreateEntryInput {
  id?: string;
  title?: string;
  body_json?: JSONContent;
  body_markdown?: string;
  entry_date?: string;
  tags?: string[];
  visibility?: EntryVisibility;
  timeline_id?: string | null;
  timeline_name?: string | null;
  author_id?: string | null;
  author_name?: string | null;
  location_name?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface UpdateEntryInput {
  title?: string;
  body_json?: JSONContent;
  body_markdown?: string;
  entry_date?: string;
  tags?: string[];
  visibility?: EntryVisibility;
  timeline_id?: string | null;
  timeline_name?: string | null;
  location_name?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

/**
 * Guarantees every entry record (new, migrated, or imported) has an explicit
 * safe default of `visibility: "private"` and `timeline_id: null`.
 */
export function normalizeLocalEntry(
  entry: LocalJournalEntry
): LocalJournalEntry {
  const visibility: EntryVisibility =
    entry.visibility === "shared" && entry.timeline_id ? "shared" : "private";

  return {
    ...entry,
    visibility,
    timeline_id: visibility === "shared" ? (entry.timeline_id ?? null) : null,
    timeline_name:
      visibility === "shared" ? (entry.timeline_name ?? null) : null,
    server_version: entry.server_version ?? null,
  };
}

export function getTodayIsoDate(): string {
  return format(new Date(), "yyyy-MM-dd");
}

export function generateClientUuid(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return uuidv4();
}

/**
 * Converts a local IndexedDB entry + its ordered attachments into the
 * Phase 2 `JournalEntry` view-model used by EntryPreviewCard and feeds.
 */
export function toJournalEntryPreview(
  entry: LocalJournalEntry,
  attachments: LocalEntryAttachment[] = []
): JournalEntry {
  const activeAttachments = attachments
    .filter((item) => item.deleted_at === null)
    .sort((a, b) => a.sort_order - b.sort_order);

  const primaryAttachment = activeAttachments[0];
  const plainExcerpt = markdownToPlainExcerpt(entry.body_markdown);
  const paragraphs = entry.body_markdown
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return {
    id: entry.id,
    title: entry.title.trim() || "Untitled entry",
    excerpt:
      plainExcerpt ||
      (activeAttachments.length > 0
        ? `${activeAttachments.length} ${activeAttachments.length === 1 ? "photo" : "photos"} attached.`
        : "Empty draft — tap to continue writing."),
    content: paragraphs,
    entryDate: entry.entry_date,
    lastEditedAt: entry.updated_at,
    tags: entry.tags && entry.tags.length > 0 ? entry.tags : undefined,
    locationName: entry.location_name?.trim() || undefined,
    thumbnailUrl:
      primaryAttachment?.local_thumb_data_url ||
      (primaryAttachment?.cloudinary_url
        ? buildCloudinaryDeliveryUrl(primaryAttachment.cloudinary_url, "card")
        : undefined),
    thumbnailAlt:
      primaryAttachment?.alt_text ??
      (primaryAttachment
        ? `Photo attached to ${entry.title.trim() || "journal entry"}`
        : undefined),
    attachmentCount: activeAttachments.length,
    syncStatus: entry.sync_state,
    visibility: entry.visibility ?? "private",
    timelineId: entry.timeline_id ?? null,
    timelineName: entry.timeline_name ?? undefined,
    authorId: entry.author_id ?? undefined,
    authorName: entry.author_name?.trim() || undefined,
  };
}

export async function createEntry(
  input: CreateEntryInput = {},
  database?: MemoraDatabase
): Promise<LocalJournalEntry> {
  const db = database ?? (await ensureDatabaseOpen());
  const now = new Date().toISOString();
  const bodyJson = input.body_json ?? EMPTY_TIPTAP_DOC;
  const bodyMarkdown =
    input.body_markdown !== undefined
      ? input.body_markdown
      : tiptapJsonToMarkdown(bodyJson);

  const normalizedTags = Array.from(
    new Set((input.tags ?? []).map(normalizeTagName).filter(Boolean))
  );

  const isExplicitShared =
    input.visibility === "shared" && Boolean(input.timeline_id);

  const record: LocalJournalEntry = normalizeLocalEntry({
    id: input.id ?? generateClientUuid(),
    title: input.title ?? "",
    body_markdown: bodyMarkdown,
    body_json: bodyJson,
    entry_date: input.entry_date ?? getTodayIsoDate(),
    created_at: now,
    updated_at: now,
    location_name: input.location_name ?? null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    version: 1,
    server_version: null,
    deleted_at: null,
    sync_state: "saved_locally",
    tags: normalizedTags,
    // Always default new entries to private unless explicitly assigned to a shared timeline
    visibility: isExplicitShared ? "shared" : "private",
    timeline_id: isExplicitShared ? (input.timeline_id ?? null) : null,
    timeline_name: isExplicitShared ? (input.timeline_name ?? null) : null,
    author_id: input.author_id ?? null,
    author_name: input.author_name?.trim() || null,
  });

  await db.transaction(
    "rw",
    [db.entries, db.sync_mutations, db.tags],
    async () => {
      await ensureTagsExistInTx(db.tags, normalizedTags);
      await db.entries.put(record);
      await enqueueEntryMutationInTx(db.sync_mutations, {
        entry: record,
        operation: "create",
        baseVersion: null,
      });
    }
  );

  notifyLocalMutation();
  return record;
}

export async function getEntryById(
  id: string,
  database?: MemoraDatabase
): Promise<LocalJournalEntry | undefined> {
  const db = database ?? (await ensureDatabaseOpen());
  const entry = await db.entries.get(id);
  if (!entry || entry.deleted_at !== null) {
    return undefined;
  }
  return entry;
}

export async function listActiveEntries(
  database?: MemoraDatabase
): Promise<LocalJournalEntry[]> {
  const db = database ?? (await ensureDatabaseOpen());
  const all = await db.entries.toArray();
  return all
    .filter((entry) => entry.deleted_at === null)
    .sort((a, b) => {
      const byDate = b.entry_date.localeCompare(a.entry_date);
      if (byDate !== 0) return byDate;
      return b.updated_at.localeCompare(a.updated_at);
    });
}

export async function updateEntry(
  id: string,
  patch: UpdateEntryInput,
  database?: MemoraDatabase
): Promise<LocalJournalEntry> {
  const db = database ?? (await ensureDatabaseOpen());

  const updated = await db.transaction(
    "rw",
    [db.entries, db.sync_mutations, db.tags],
    async () => {
      const existing = await db.entries.get(id);
      if (!existing || existing.deleted_at !== null) {
        throw new Error("Journal entry not found.");
      }

      const nextBodyJson = patch.body_json ?? existing.body_json;
      const nextBodyMarkdown =
        patch.body_markdown !== undefined
          ? patch.body_markdown
          : patch.body_json !== undefined
            ? tiptapJsonToMarkdown(nextBodyJson)
            : existing.body_markdown;

      const normalizedExisting = normalizeLocalEntry(existing);
      const nextVisibility = patch.visibility ?? normalizedExisting.visibility;
      const nextTimelineId =
        nextVisibility === "private"
          ? null
          : patch.timeline_id !== undefined
            ? patch.timeline_id
            : (normalizedExisting.timeline_id ?? null);
      const nextTimelineName =
        nextVisibility === "private"
          ? null
          : patch.timeline_name !== undefined
            ? patch.timeline_name
            : (normalizedExisting.timeline_name ?? null);
      const nextTags =
        patch.tags !== undefined
          ? Array.from(new Set(patch.tags.map(normalizeTagName).filter(Boolean)))
          : existing.tags;

      const nextRecord: LocalJournalEntry = normalizeLocalEntry({
        ...normalizedExisting,
        title: patch.title !== undefined ? patch.title : existing.title,
        body_json: nextBodyJson,
        body_markdown: nextBodyMarkdown,
        entry_date: patch.entry_date ?? existing.entry_date,
        tags: nextTags,
        visibility: nextVisibility,
        timeline_id: nextTimelineId,
        timeline_name: nextTimelineName,
        location_name:
          patch.location_name !== undefined
            ? patch.location_name
            : existing.location_name,
        latitude:
          patch.latitude !== undefined ? patch.latitude : existing.latitude,
        longitude:
          patch.longitude !== undefined ? patch.longitude : existing.longitude,
        created_at: existing.created_at,
        updated_at: new Date().toISOString(),
        version: existing.version + 1,
        server_version: normalizedExisting.server_version ?? null,
        sync_state:
          normalizedExisting.server_version !== null
            ? "pending_sync"
            : "saved_locally",
      });

      await ensureTagsExistInTx(db.tags, nextTags);
      await db.entries.put(nextRecord);
      await enqueueEntryMutationInTx(db.sync_mutations, {
        entry: nextRecord,
        operation:
          normalizedExisting.server_version === null ? "create" : "update",
        baseVersion: normalizedExisting.server_version ?? null,
      });

      return nextRecord;
    }
  );

  notifyLocalMutation();
  return updated;
}

/**
 * Atomically deletes an entry and its local attachments from active views.
 * - If the entry has never been synced to cloud (`server_version === null`) and has no
 *   in-flight create, cancels its pending create mutation and deletes locally.
 * - If the entry has been synced (`server_version !== null`), records a local tombstone
 *   (`deleted_at`) and enqueues a cloud `delete` mutation in the same Dexie transaction.
 */
export async function deleteEntryAndAttachments(
  id: string,
  database?: MemoraDatabase
): Promise<void> {
  const db = database ?? (await ensureDatabaseOpen());
  const now = new Date().toISOString();

  await db.transaction(
    "rw",
    [db.entries, db.attachments, db.sync_mutations],
    async () => {
      const existing = await db.entries.get(id);
      if (!existing) return;

      const entryAttachments = await db.attachments
        .where("entry_id")
        .equals(id)
        .toArray();

      // Remove pending local attachment mutations for this entry
      for (const att of entryAttachments) {
        const attMutations = await db.sync_mutations
          .where("[entity_type+entity_id]")
          .equals(["attachment", att.id])
          .toArray();
        const removable = attMutations
          .filter((m) => m.status !== "processing")
          .map((m) => m.id);
        if (removable.length > 0) {
          await db.sync_mutations.bulkDelete(removable);
        }
      }

      const enqueued = await enqueueEntryMutationInTx(db.sync_mutations, {
        entry: { ...existing, deleted_at: now },
        operation: "delete",
        baseVersion: existing.server_version ?? null,
      });

      if (enqueued === null) {
        // Never synced to cloud — remove completely from local IndexedDB
        await db.attachments.where("entry_id").equals(id).delete();
        await db.entries.delete(id);
      } else {
        // Already synced (or mid-flight) — persist tombstone until server confirms
        await db.entries.update(id, {
          deleted_at: now,
          updated_at: now,
          sync_state: "pending_sync",
        });
        await Promise.all(
          entryAttachments.map((att) =>
            db.attachments.update(att.id, { deleted_at: now })
          )
        );
      }
    }
  );

  notifyLocalMutation();
}
