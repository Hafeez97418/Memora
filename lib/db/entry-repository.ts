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
import { ensureDatabaseOpen } from "./database";

export interface CreateEntryInput {
  id?: string;
  title?: string;
  body_json?: JSONContent;
  body_markdown?: string;
  entry_date?: string;
  tags?: string[];
  visibility?: EntryVisibility;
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
    thumbnailUrl: primaryAttachment?.local_thumb_data_url,
    thumbnailAlt:
      primaryAttachment?.alt_text ??
      (primaryAttachment
        ? `Photo attached to ${entry.title.trim() || "journal entry"}`
        : undefined),
    attachmentCount: activeAttachments.length,
    syncStatus: entry.sync_state,
    visibility: entry.visibility ?? "private",
    timelineName: entry.timeline_name ?? undefined,
  };
}

export async function createEntry(
  input: CreateEntryInput = {}
): Promise<LocalJournalEntry> {
  const db = await ensureDatabaseOpen();
  const now = new Date().toISOString();
  const bodyJson = input.body_json ?? EMPTY_TIPTAP_DOC;
  const bodyMarkdown =
    input.body_markdown !== undefined
      ? input.body_markdown
      : tiptapJsonToMarkdown(bodyJson);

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
    deleted_at: null,
    sync_state: "saved_locally",
    tags: input.tags ?? [],
    // Always default new entries to private with no shared timeline assignment
    visibility: "private",
    timeline_id: null,
    timeline_name: null,
  });

  await db.entries.put(record);
  return record;
}

export async function getEntryById(
  id: string
): Promise<LocalJournalEntry | undefined> {
  const db = await ensureDatabaseOpen();
  const entry = await db.entries.get(id);
  if (!entry || entry.deleted_at !== null) {
    return undefined;
  }
  return entry;
}

export async function listActiveEntries(): Promise<LocalJournalEntry[]> {
  const db = await ensureDatabaseOpen();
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
  patch: UpdateEntryInput
): Promise<LocalJournalEntry> {
  const db = await ensureDatabaseOpen();

  return db.transaction("rw", db.entries, async () => {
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

    const updated: LocalJournalEntry = normalizeLocalEntry({
      ...normalizedExisting,
      title: patch.title !== undefined ? patch.title : existing.title,
      body_json: nextBodyJson,
      body_markdown: nextBodyMarkdown,
      entry_date: patch.entry_date ?? existing.entry_date,
      tags: patch.tags !== undefined ? patch.tags : existing.tags,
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
      // Always preserve original created_at and increment local version
      created_at: existing.created_at,
      updated_at: new Date().toISOString(),
      version: existing.version + 1,
      sync_state: "saved_locally",
    });

    await db.entries.put(updated);
    return updated;
  });
}

/**
 * Atomically deletes an entry and all of its local attachments from IndexedDB.
 */
export async function deleteEntryAndAttachments(id: string): Promise<void> {
  const db = await ensureDatabaseOpen();

  await db.transaction("rw", db.entries, db.attachments, async () => {
    await db.attachments.where("entry_id").equals(id).delete();
    await db.entries.delete(id);
  });
}
