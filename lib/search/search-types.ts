import type { JournalEntry } from "@/lib/types/journal";

export interface SearchIndexDocument {
  id: string;
  title: string;
  bodyText: string;
  tagsText: string;
  locationName: string;
  /** Internal tracking signature used strictly for incremental index sync (never indexed) */
  signature: string;
}

export interface HighlightSegment {
  text: string;
  highlighted: boolean;
}

export interface JournalSearchHit {
  entry: JournalEntry;
  score: number;
  matchedTerms: string[];
  matchedFields: string[];
  snippet: string;
}
