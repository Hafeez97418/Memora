import type { JSONContent } from "@tiptap/react";

export type SyncState =
  | "saved_locally"
  | "pending_sync"
  | "syncing"
  | "synced"
  | "sync_failed"
  | "conflict";

export type SaveStatus = "idle" | "saving" | "saved_locally" | "save_failed";

export type EntryVisibility = "private" | "shared";

export type LocalTimelineRole = "owner" | "contributor" | "viewer";

export interface LocalTimelineRecord {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  is_personal: boolean;
  role: LocalTimelineRole;
  member_count: number;
  entry_count: number;
  access_revoked: boolean;
  updated_at: string;
  synced_at: string;
}

export type AttachmentUploadState =
  | "local_only"
  | "pending_upload"
  | "uploading"
  | "uploaded"
  | "upload_failed";

/**
 * Primary IndexedDB record for a journal entry (T10).
 * Designed to stay compatible with Phase 6 cloud synchronization and Phase 8/9 metadata.
 */
export interface LocalJournalEntry {
  id: string;
  title: string;
  body_markdown: string;
  body_json: JSONContent;
  /** Calendar date in YYYY-MM-DD format */
  entry_date: string;
  /** ISO-8601 timestamp */
  created_at: string;
  /** ISO-8601 timestamp */
  updated_at: string;
  location_name?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  version: number;
  /** Last version acknowledged by Neon PostgreSQL (null until first successful sync) */
  server_version?: number | null;
  deleted_at: string | null;
  sync_state: SyncState;
  /** Future-ready local fields for tags and timeline relationships */
  tags?: string[];
  visibility?: EntryVisibility;
  timeline_id?: string | null;
  timeline_name?: string | null;
  /** Canonical PostgreSQL author UUID (populated on create/pull for Contributor UI ownership cues) */
  author_id?: string | null;
  /** Display name (or fallback email) of the entry author for shared timelines */
  author_name?: string | null;
}

/**
 * Primary IndexedDB record for a local photo attachment (T10, T13).
 * Stores the compressed image binary as a Blob (never Base64) and a 300px thumbnail for fast offline display.
 */
export interface LocalEntryAttachment {
  id: string;
  entry_id: string;
  local_blob: Blob;
  local_thumb_data_url: string;
  mime_type: string;
  width: number;
  height: number;
  file_size_bytes: number;
  sort_order: number;
  created_at: string;
  deleted_at: string | null;
  /** Cloud media metadata for Phase 7 Cloudinary synchronization */
  cloudinary_public_id?: string | null;
  cloudinary_url?: string | null;
  upload_state?: AttachmentUploadState;
  upload_attempts?: number;
  upload_next_retry_at?: string | null;
  upload_error?: string | null;
  uploaded_at?: string | null;
  server_synced?: boolean;
  alt_text?: string | null;
}

/**
 * Presentation view-model consumed by EntryPreviewCard, JournalFeed, RecentEntries, Calendar, and Search.
 */
export interface JournalEntry {
  id: string;
  title: string;
  excerpt: string;
  content: string[];
  /** Calendar date in YYYY-MM-DD format */
  entryDate: string;
  /** Optional ISO timestamp for last edit */
  lastEditedAt?: string;
  tags?: string[];
  locationName?: string;
  thumbnailUrl?: string;
  thumbnailAlt?: string;
  attachmentCount?: number;
  syncStatus: SyncState;
  visibility: EntryVisibility;
  timelineId?: string | null;
  timelineName?: string;
  authorId?: string;
  authorName?: string;
}

export interface SharedTimeline {
  id: string;
  name: string;
  description: string;
  role: "Owner" | "Contributor" | "Viewer";
  members: string[];
  entryCount: number;
  lastActivity: string;
}
