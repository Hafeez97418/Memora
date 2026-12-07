import MiniSearch from "minisearch";
import type { LocalJournalEntry } from "@/lib/types/journal";
import { extractSearchableEntryBody } from "./text-extractor";
import type { SearchIndexDocument } from "./search-types";

export interface RawMiniSearchMatch {
  id: string;
  score: number;
  terms: string[];
  match: Record<string, string[]>;
}

function buildDocumentSignature(entry: LocalJournalEntry): string {
  const tagKey = (entry.tags ?? []).join(",");
  return `${entry.updated_at}|${entry.version}|${entry.title}|${entry.location_name ?? ""}|${tagKey}|${entry.body_markdown.length}`;
}

function toSearchDocument(entry: LocalJournalEntry): SearchIndexDocument {
  return {
    id: entry.id,
    title: entry.title.trim(),
    bodyText: extractSearchableEntryBody(entry),
    tagsText: (entry.tags ?? []).join(" "),
    locationName: (entry.location_name ?? "").trim(),
    signature: buildDocumentSignature(entry),
  };
}

/**
 * Stateful offline MiniSearch index that mirrors active Dexie entries incrementally
 * (only inserting, replacing, or discarding changed/deleted records — never rebuilding
 * the entire index on every search keystroke).
 */
export class JournalSearchIndex {
  private readonly miniSearch: MiniSearch<SearchIndexDocument>;
  private readonly indexedSignatures = new Map<string, string>();
  private readonly bodyById = new Map<string, string>();

  constructor() {
    this.miniSearch = new MiniSearch<SearchIndexDocument>({
      idField: "id",
      fields: ["title", "bodyText", "tagsText", "locationName"],
      storeFields: ["id"],
      searchOptions: {
        boost: {
          title: 3.0,
          tagsText: 2.2,
          locationName: 1.8,
          bodyText: 1.0,
        },
        prefix: true,
        fuzzy: 0.2,
        combineWith: "AND",
      },
    });
  }

  /**
   * Incrementally reconciles the in-memory MiniSearch index with the latest
   * active Dexie entries. Deleted or missing entries are discarded immediately.
   */
  public syncEntries(entries: LocalJournalEntry[]): {
    added: number;
    updated: number;
    removed: number;
  } {
    const activeEntries = entries.filter((e) => e.deleted_at === null);
    const activeIds = new Set<string>();
    let added = 0;
    let updated = 0;
    let removed = 0;

    for (const entry of activeEntries) {
      activeIds.add(entry.id);
      const nextSig = buildDocumentSignature(entry);
      const prevSig = this.indexedSignatures.get(entry.id);

      if (prevSig === nextSig) {
        continue;
      }

      const doc = toSearchDocument(entry);
      if (prevSig !== undefined) {
        this.miniSearch.discard(entry.id);
        this.miniSearch.add(doc);
        updated += 1;
      } else {
        this.miniSearch.add(doc);
        added += 1;
      }

      this.indexedSignatures.set(entry.id, nextSig);
      this.bodyById.set(entry.id, doc.bodyText);
    }

    for (const existingId of Array.from(this.indexedSignatures.keys())) {
      if (!activeIds.has(existingId)) {
        this.miniSearch.discard(existingId);
        this.indexedSignatures.delete(existingId);
        this.bodyById.delete(existingId);
        removed += 1;
      }
    }

    return { added, updated, removed };
  }

  public clear(): void {
    this.miniSearch.removeAll();
    this.indexedSignatures.clear();
    this.bodyById.clear();
  }

  public getDocumentBody(entryId: string): string {
    return this.bodyById.get(entryId) ?? "";
  }

  public get size(): number {
    return this.indexedSignatures.size;
  }

  /**
   * Executes an offline ranked full-text search supporting multi-word,
   * partial-word (prefix), and mild typo-tolerant matching.
   */
  public search(rawQuery: string): RawMiniSearchMatch[] {
    const trimmed = rawQuery.trim();
    if (!trimmed) return [];

    // Primary AND match for precise multi-word queries
    let hits = this.miniSearch.search(trimmed, {
      prefix: true,
      fuzzy: (term) => (term.length >= 4 ? 0.2 : false),
      combineWith: "AND",
    });

    // If strict AND yields no results on multi-word queries, fall back to OR ranked by relevance
    if (hits.length === 0 && /\s+/.test(trimmed)) {
      hits = this.miniSearch.search(trimmed, {
        prefix: true,
        fuzzy: (term) => (term.length >= 4 ? 0.2 : false),
        combineWith: "OR",
      });
    }

    return hits.map((hit) => ({
      id: String(hit.id),
      score: hit.score,
      terms: hit.terms,
      match: hit.match,
    }));
  }
}
