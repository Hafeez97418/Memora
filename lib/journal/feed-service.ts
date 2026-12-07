import { format } from "date-fns";
import type { JournalEntry } from "@/lib/types/journal";
import {
  diffCalendarDays,
  getTodayLocalIsoDate,
  parseLocalIsoDate,
} from "./calendar-service";

export const DEFAULT_FEED_PAGE_SIZE = 20;

export interface FeedDateSection {
  id: string;
  label: string;
  entries: JournalEntry[];
}

/**
 * Sorts journal entries strictly by `entryDate` descending, using `lastEditedAt`
 * descending as a stable secondary tiebreaker.
 */
export function sortEntriesChronologically<T extends JournalEntry>(
  entries: T[]
): T[] {
  return [...entries].sort((a, b) => {
    const byDate = b.entryDate.localeCompare(a.entryDate);
    if (byDate !== 0) return byDate;
    return (b.lastEditedAt ?? "").localeCompare(a.lastEditedAt ?? "");
  });
}

/**
 * Groups chronologically sorted entries into calm editorial date sections:
 * - Today
 * - Yesterday
 * - Earlier this week (2–6 days ago)
 * - Previous weeks (7–29 days ago within recent history)
 * - Month and year headings (e.g. "November 2026") for older or future entries
 *
 * Uses pure local `YYYY-MM-DD` calendar arithmetic to avoid timezone shifts.
 */
export function groupEntriesByDateSection(
  entries: JournalEntry[],
  referenceDateIso: string = getTodayLocalIsoDate()
): FeedDateSection[] {
  const sorted = sortEntriesChronologically(entries);
  const sections: FeedDateSection[] = [];
  const sectionMap = new Map<string, FeedDateSection>();

  for (const entry of sorted) {
    const dayDiff = diffCalendarDays(referenceDateIso, entry.entryDate);
    let key: string;
    let label: string;

    if (dayDiff === 0) {
      key = "today";
      label = "Today";
    } else if (dayDiff === 1) {
      key = "yesterday";
      label = "Yesterday";
    } else if (dayDiff >= 2 && dayDiff <= 6) {
      key = "earlier_this_week";
      label = "Earlier this week";
    } else if (dayDiff >= 7 && dayDiff <= 29) {
      key = "previous_weeks";
      label = "Previous weeks";
    } else {
      const parsed = parseLocalIsoDate(entry.entryDate);
      if (parsed) {
        key = `month_${entry.entryDate.slice(0, 7)}`;
        label = format(parsed, "MMMM yyyy");
      } else {
        key = "undated";
        label = "Earlier";
      }
    }

    let section = sectionMap.get(key);
    if (!section) {
      section = { id: key, label, entries: [] };
      sectionMap.set(key, section);
      sections.push(section);
    }
    section.entries.push(entry);
  }

  return sections;
}

/**
 * Collects unique available `YYYY-MM` months present across entries (newest first)
 * for month/year filtering dropdowns.
 */
export function extractAvailableMonths(
  entries: JournalEntry[]
): { value: string; label: string }[] {
  const monthKeys = new Set<string>();
  for (const entry of entries) {
    if (/^\d{4}-\d{2}/.test(entry.entryDate)) {
      monthKeys.add(entry.entryDate.slice(0, 7));
    }
  }

  return Array.from(monthKeys)
    .sort((a, b) => b.localeCompare(a))
    .map((key) => {
      const parsed = parseLocalIsoDate(`${key}-01`);
      return {
        value: key,
        label: parsed ? format(parsed, "MMMM yyyy") : key,
      };
    });
}
