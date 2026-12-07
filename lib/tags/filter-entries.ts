import type { JournalEntry } from "@/lib/types/journal";
import { normalizeTagName } from "@/lib/validation/tags";
import type { JournalFilterCriteria } from "./tag-types";

/**
 * Counts how many non-default filter facets are currently active.
 */
export function countActiveFilters(criteria: JournalFilterCriteria): number {
  let count = 0;
  if (criteria.tags.length > 0) count += criteria.tags.length;
  if (criteria.dateFrom) count += 1;
  if (criteria.dateTo) count += 1;
  if (criteria.month) count += 1;
  if (criteria.hasAttachments) count += 1;
  if (criteria.visibility !== "all") count += 1;
  if (criteria.syncState !== "all") count += 1;
  return count;
}

/**
 * Pure, composable multi-criteria filter shared across the Journal Feed and Search views.
 * All date comparisons operate strictly on local ISO calendar strings (`YYYY-MM-DD`).
 */
export function filterJournalEntries<T extends JournalEntry>(
  entries: T[],
  criteria: JournalFilterCriteria
): T[] {
  const requiredTags = criteria.tags.map(normalizeTagName).filter(Boolean);

  return entries.filter((entry) => {
    if (requiredTags.length > 0) {
      const entryTags = new Set((entry.tags ?? []).map(normalizeTagName));
      for (const reqTag of requiredTags) {
        if (!entryTags.has(reqTag)) return false;
      }
    }

    if (criteria.month && !entry.entryDate.startsWith(criteria.month)) {
      return false;
    }

    if (criteria.dateFrom && entry.entryDate < criteria.dateFrom) {
      return false;
    }

    if (criteria.dateTo && entry.entryDate > criteria.dateTo) {
      return false;
    }

    if (criteria.hasAttachments && (entry.attachmentCount ?? 0) === 0) {
      return false;
    }

    if (
      criteria.visibility !== "all" &&
      entry.visibility !== criteria.visibility
    ) {
      return false;
    }

    if (
      criteria.syncState !== "all" &&
      entry.syncStatus !== criteria.syncState
    ) {
      return false;
    }

    return true;
  });
}
