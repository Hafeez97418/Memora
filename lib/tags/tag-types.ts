import type { EntryVisibility, SyncState } from "@/lib/types/journal";

export interface LocalTagRecord {
  id: string;
  name: string;
  /** Lowercased canonical name for case-insensitive uniqueness */
  name_lower: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface TagWithCount extends LocalTagRecord {
  entryCount: number;
}

export interface JournalFilterCriteria {
  tags: string[];
  dateFrom: string;
  dateTo: string;
  month: string;
  hasAttachments: boolean;
  visibility: "all" | EntryVisibility;
  syncState: "all" | SyncState;
}

export const EMPTY_JOURNAL_FILTERS: JournalFilterCriteria = {
  tags: [],
  dateFrom: "",
  dateTo: "",
  month: "",
  hasAttachments: false,
  visibility: "all",
  syncState: "all",
};
