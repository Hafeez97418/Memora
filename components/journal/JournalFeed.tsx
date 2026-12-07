"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, PenLine } from "lucide-react";
import type { JournalEntry } from "@/lib/types/journal";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import {
  DEFAULT_FEED_PAGE_SIZE,
  extractAvailableMonths,
  groupEntriesByDateSection,
  sortEntriesChronologically,
} from "@/lib/journal/feed-service";
import { getTodayLocalIsoDate } from "@/lib/journal/calendar-service";
import {
  EMPTY_JOURNAL_FILTERS,
  type JournalFilterCriteria,
} from "@/lib/tags/tag-types";
import {
  countActiveFilters,
  filterJournalEntries,
} from "@/lib/tags/filter-entries";
import { Button } from "@/components/ui/button";
import { EntryPreviewCard } from "./EntryPreviewCard";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { JournalFilters } from "@/components/tags/JournalFilters";
import { TagManager } from "@/components/tags/TagManager";
import { ExportDialog } from "@/components/export/ExportDialog";

interface JournalFeedProps {
  entries: JournalEntry[];
}

export function JournalFeed({ entries }: JournalFeedProps) {
  const hydrated = useHydrated();
  const [filters, setFilters] = React.useState<JournalFilterCriteria>(
    EMPTY_JOURNAL_FILTERS
  );
  const [visibleLimit, setVisibleLimit] = React.useState(
    DEFAULT_FEED_PAGE_SIZE
  );

  const sortedEntries = React.useMemo(
    () => sortEntriesChronologically(entries),
    [entries]
  );

  const availableTags = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of sortedEntries) {
      for (const tag of entry.tags ?? []) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [sortedEntries]);

  const availableMonths = React.useMemo(
    () => extractAvailableMonths(sortedEntries),
    [sortedEntries]
  );

  const filteredEntries = React.useMemo(
    () => filterJournalEntries(sortedEntries, filters),
    [sortedEntries, filters]
  );

  const paginatedEntries = React.useMemo(
    () => filteredEntries.slice(0, visibleLimit),
    [filteredEntries, visibleLimit]
  );

  const todayIso = hydrated ? getTodayLocalIsoDate() : "2026-01-01";
  const sections = React.useMemo(
    () => groupEntriesByDateSection(paginatedEntries, todayIso),
    [paginatedEntries, todayIso]
  );

  const activeFilterCount = countActiveFilters(filters);
  const hasMore = filteredEntries.length > paginatedEntries.length;

  const handleFiltersChange = React.useCallback(
    (next: JournalFilterCriteria) => {
      setFilters(next);
      setVisibleLimit(DEFAULT_FEED_PAGE_SIZE);
    },
    []
  );

  return (
    <div className="flex flex-col gap-7">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[34px]">
            My journal
          </h1>
          <p className="text-[15px] leading-relaxed text-text-secondary">
            {sortedEntries.length}{" "}
            {sortedEntries.length === 1 ? "entry" : "entries"} in reverse
            chronological order. Works offline.
          </p>
        </div>

        <div className="flex flex-wrap items-center md:justify-end gap-2">
          <TagManager />
          <ExportDialog
            entries={sortedEntries}
            filteredEntryIds={
              activeFilterCount > 0
                ? filteredEntries.map((e) => e.id)
                : undefined
            }
            availableTags={availableTags.map((t) => t.name)}
          />
          <Button
            render={<Link href="/journal/new" />}
            nativeButton={false}
            className="w-full sm:w-auto"
          >
            <PenLine data-icon="inline-start" />
            New entry
          </Button>
        </div>
      </header>

      {sortedEntries.length > 0 && (
        <JournalFilters
          filters={filters}
          onChange={handleFiltersChange}
          availableTags={availableTags}
          availableMonths={availableMonths}
          totalCount={sortedEntries.length}
          filteredCount={filteredEntries.length}
        />
      )}

      {filteredEntries.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={
            activeFilterCount > 0
              ? "No entries match your filters"
              : "Your journal is empty"
          }
          description={
            activeFilterCount > 0
              ? "Try adjusting or clearing active filters to view your full notebook."
              : "Start your first private note. Everything you write is stored locally first."
          }
          actionLabel="New entry"
          actionHref="/journal/new"
          secondaryActionLabel={
            activeFilterCount > 0 ? "Clear filters" : undefined
          }
          onSecondaryAction={
            activeFilterCount > 0
              ? () => handleFiltersChange({ ...EMPTY_JOURNAL_FILTERS })
              : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-8">
          {sections.map((section) => (
            <section
              key={section.id}
              aria-labelledby={`feed-section-${section.id}`}
              className="flex flex-col gap-3.5"
            >
              <h2
                id={`feed-section-${section.id}`}
                className="font-serif text-lg font-medium tracking-[-0.01em] text-text-secondary"
              >
                {section.label}
              </h2>
              <div className="flex flex-col gap-3.5">
                {section.entries.map((entry) => (
                  <EntryPreviewCard key={entry.id} entry={entry} />
                ))}
              </div>
            </section>
          ))}

          {hasMore && (
            <div className="flex justify-center pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setVisibleLimit((prev) => prev + DEFAULT_FEED_PAGE_SIZE)
                }
              >
                Show more entries ({filteredEntries.length - paginatedEntries.length}{" "}
                remaining)
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
