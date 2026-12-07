import type { JournalEntry } from "@/lib/types/journal";
import type { JournalFilterCriteria } from "@/lib/tags/tag-types";
import { filterJournalEntries } from "@/lib/tags/filter-entries";
import type { JournalSearchIndex } from "./search-index";
import type { HighlightSegment, JournalSearchHit } from "./search-types";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeQueryTokens(rawQuery: string, matchedTerms: string[]): string[] {
  const fromQuery = rawQuery
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/^#+/, "").trim())
    .filter((t) => t.length >= 2);
  const merged = Array.from(new Set([...fromQuery, ...matchedTerms]))
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length);
  return merged;
}

/**
 * Splits text into XSS-safe highlight segments for React rendering (never uses innerHTML).
 */
export function splitHighlightSegments(
  text: string,
  terms: string[]
): HighlightSegment[] {
  if (!text) return [];
  const cleanTerms = Array.from(
    new Set(terms.map((t) => t.trim()).filter((t) => t.length >= 2))
  ).sort((a, b) => b.length - a.length);

  if (cleanTerms.length === 0) {
    return [{ text, highlighted: false }];
  }

  const regex = new RegExp(`(${cleanTerms.map(escapeRegExp).join("|")})`, "gi");
  const segments: HighlightSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: text.slice(lastIndex, match.index),
        highlighted: false,
      });
    }
    segments.push({ text: match[0], highlighted: true });
    lastIndex = match.index + match[0].length;
    if (match[0].length === 0) break;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), highlighted: false });
  }

  return segments;
}

/**
 * Builds a focused contextual excerpt centered around the earliest matched term.
 */
export function buildMatchingExcerpt(
  bodyText: string,
  fallbackExcerpt: string,
  terms: string[],
  maxLength = 210
): string {
  const source = bodyText.trim() || fallbackExcerpt.trim();
  if (!source) return fallbackExcerpt;
  if (source.length <= maxLength) return source;

  const lower = source.toLowerCase();
  let bestIdx = -1;
  for (const term of terms) {
    const idx = lower.indexOf(term.toLowerCase());
    if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
      bestIdx = idx;
    }
  }

  if (bestIdx === -1 || bestIdx < 45) {
    return `${source.slice(0, maxLength).trimEnd()}…`;
  }

  const start = Math.max(0, bestIdx - 55);
  const end = Math.min(source.length, start + maxLength);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < source.length ? "…" : "";
  return `${prefix}${source.slice(start, end).trim()}${suffix}`;
}

/**
 * Executes an offline MiniSearch query combined with structured `JournalFilterCriteria`.
 */
export function searchAndFilterEntries(params: {
  index: JournalSearchIndex;
  entries: JournalEntry[];
  query: string;
  filters: JournalFilterCriteria;
}): JournalSearchHit[] {
  const { index, entries, query, filters } = params;
  const filteredEntries = filterJournalEntries(entries, filters);
  const trimmedQuery = query.trim();

  if (!trimmedQuery) {
    return filteredEntries.map((entry) => ({
      entry,
      score: 0,
      matchedTerms: [],
      matchedFields: [],
      snippet: entry.excerpt,
    }));
  }

  const allowedById = new Map(filteredEntries.map((e) => [e.id, e]));
  const rawMatches = index.search(trimmedQuery);
  const hits: JournalSearchHit[] = [];

  for (const match of rawMatches) {
    const entry = allowedById.get(match.id);
    if (!entry) continue;

    const matchedFields = Array.from(
      new Set(Object.values(match.match).flat())
    );
    const highlightTerms = normalizeQueryTokens(trimmedQuery, match.terms);
    const bodyText = index.getDocumentBody(entry.id);
    const snippet = buildMatchingExcerpt(bodyText, entry.excerpt, highlightTerms);

    hits.push({
      entry,
      score: match.score,
      matchedTerms: highlightTerms,
      matchedFields,
      snippet,
    });
  }

  return hits;
}
