import type { JSONContent } from "@tiptap/react";
import type { SyncEntityType, SyncOperation } from "@/lib/validation/sync";

export type SyncMutationStatus =
  | "pending"
  | "processing"
  | "failed"
  | "conflict";

export interface SyncMutationRecord {
  id: string;
  entity_type: SyncEntityType;
  entity_id: string;
  operation: SyncOperation;
  payload: Record<string, unknown>;
  /** Cloud version this mutation was derived from; null for new unsynced entities */
  base_version: number | null;
  created_at: string;
  updated_at: string;
  attempt_count: number;
  last_attempt_at: string | null;
  next_retry_at: string | null;
  status: SyncMutationStatus;
  last_error: string | null;
}

export interface SyncEntrySnapshot {
  title: string;
  body_markdown: string;
  body_json?: JSONContent;
  entry_date: string;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
  tags: string[];
  timeline_id: string | null;
  version: number;
  updated_at: string;
  deleted_at: string | null;
}

export type SyncConflictType =
  | "edit_edit"
  | "local_delete_cloud_edit"
  | "local_edit_cloud_delete";

export interface SyncConflictRecord {
  id: string;
  entry_id: string;
  mutation_id: string | null;
  conflict_type: SyncConflictType;
  local_snapshot: SyncEntrySnapshot;
  cloud_snapshot: SyncEntrySnapshot;
  created_at: string;
  resolved_at: string | null;
}

export interface SyncStateRecord {
  key: string;
  value: unknown;
  updated_at: string;
}

export type SyncPushOutcomeStatus =
  | "applied"
  | "already_applied"
  | "conflict"
  | "rejected";

export interface SyncServerEntryPayload {
  id: string;
  timelineId: string;
  authorId: string;
  authorName?: string | null;
  title: string;
  bodyMarkdown: string;
  entryDate: string;
  locationName: string | null;
  latitude: number | null;
  longitude: number | null;
  tags: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  isPersonal: boolean;
  timelineTitle: string;
}

export interface SyncServerAttachmentPayload {
  id: string;
  entryId: string;
  cloudinaryPublicId: string | null;
  cloudinarySecureUrl: string | null;
  mimeType: string;
  width: number;
  height: number;
  fileSizeBytes: number;
  sortOrder: number;
  createdAt: string;
  deletedAt: string | null;
}

export interface SyncPushMutationResult {
  mutationId: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperation;
  status: SyncPushOutcomeStatus;
  serverVersion?: number;
  updatedAt?: string;
  timelineId?: string;
  conflictEntry?: SyncServerEntryPayload;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
  };
}

export interface SyncPushResponse {
  results: SyncPushMutationResult[];
  serverTime: string;
}

export interface SyncServerTimelinePayload {
  id: string;
  ownerId: string;
  title: string;
  description: string | null;
  isPersonal: boolean;
  role: "owner" | "contributor" | "viewer";
  updatedAt: string;
}

export interface SyncPullResponse {
  entries: SyncServerEntryPayload[];
  attachments: SyncServerAttachmentPayload[];
  timelines: SyncServerTimelinePayload[];
  currentUserId: string;
  nextCursor: number;
  hasMore: boolean;
  serverTime: string;
  personalTimelineId: string;
}

export type GlobalSyncPhase =
  | "offline"
  | "saved_locally"
  | "pending_sync"
  | "syncing"
  | "synced"
  | "sync_failed"
  | "conflict";
