export type SyncState = "saved_locally" | "syncing" | "synced" | "sync_failed";

export type EntryVisibility = "private" | "shared";

export interface JournalEntry {
  id: string;
  title: string;
  excerpt: string;
  content: string[];
  /** Calendar date in YYYY-MM-DD format */
  entryDate: string;
  /** Optional human-friendly timestamp or ISO date for last edit */
  lastEditedAt?: string;
  tags?: string[];
  thumbnailUrl?: string;
  thumbnailAlt?: string;
  syncStatus: SyncState;
  visibility: EntryVisibility;
  timelineName?: string;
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
