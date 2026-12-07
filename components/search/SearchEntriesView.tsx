"use client";

import * as React from "react";
import Link from "next/link";
import { Lock, MapPin, Search, Users, X } from "lucide-react";
import type { JournalEntry, LocalJournalEntry } from "@/lib/types/journal";
import { JournalSearchIndex } from "@/lib/search/search-index";
import {
  searchAndFilterEntries,
  splitHighlightSegments,
} from "@/lib/search/search-service";
import type { JournalSearchHit } from "@/lib/search/search-types";
import {
  EMPTY_JOURNAL_FILTERS,
  type JournalFilterCriteria,
} from "@/lib/tags/tag-types";
import { countActiveFilters } from "@/lib/tags/filter-entries";
import { extractAvailableMonths } from "@/lib/journal/feed-service";
import { formatEntryDate, formatLastEdited } from "@/lib/utils/date";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EntryPreviewCard } from "@/components/journal/EntryPreviewCard";
import { SyncStatus } from "@/components/journal/SyncStatus";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { JournalFilters } from "@/components/tags/JournalFilters";
import { useEntries } from "@/lib/hooks/use-entries";

const SEARCH_DEBOUNCE_MS = 160;

function HighlightedText({ text, terms }: { text: string; terms: string[] }) {
  const segments = React.useMemo(
    () => splitHighlightSegments(text, terms),
    [text, terms]
  );

  return (
    <>
      {segments.map((seg, idx) =>
        seg.highlighted ? (
          <mark
            key={idx}
            className="rounded-xs bg-accent px-0.5 text-accent-foreground"
          >
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={idx}>{seg.text}</React.Fragment>
        )
      )}
    </>
  );
}

function SearchResultCard({ hit }: { hit: JournalSearchHit }) {
  const { entry, matchedTerms, snippet } = hit;
  const formattedDate = formatEntryDate(entry.entryDate);
  const lastEdited = formatLastEdited(entry.lastEditedAt);

  return (
    <article className="min-w-0">
      <Link
        href={`/journal/${entry.id}`}
        className="group block rounded-[10px] border border-border bg-surface p-4 transition-colors duration-150 outline-none hover:border-border-strong hover:bg-surface-hover/40 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/40 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-5">
            <time
              dateTime={entry.entryDate}
              className="font-medium text-text-secondary"
            >
              {formattedDate}
            </time>
            {lastEdited && (
              <>
                <span aria-hidden="true" className="text-border-strong">
                  &middot;
                </span>
                <span className="text-xs text-text-muted">
                  Edited {lastEdited}
                </span>
              </>
            )}
            <span aria-hidden="true" className="text-border-strong">
              &middot;
            </span>
            {entry.visibility === "private" ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-text-muted">
                <Lock className="size-3 shrink-0" aria-hidden="true" />
                <span>Private</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-accent-soft-text">
                <Users className="size-3 shrink-0" aria-hidden="true" />
                <span>{entry.timelineName ?? "Shared timeline"}</span>
              </span>
            )}
            {entry.locationName && (
              <>
                <span aria-hidden="true" className="text-border-strong">
                  &middot;
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-text-muted">
                  <MapPin className="size-3 shrink-0" aria-hidden="true" />
                  <HighlightedText
                    text={entry.locationName}
                    terms={matchedTerms}
                  />
                </span>
              </>
            )}
          </div>
          <SyncStatus status={entry.syncStatus} />
        </div>

        <h3 className="mt-3 font-sans text-[18px] leading-[1.35] font-semibold tracking-[-0.01em] text-foreground transition-colors group-hover:text-primary sm:text-[19px]">
          <HighlightedText text={entry.title} terms={matchedTerms} />
        </h3>

        <p className="mt-2 text-[15px] leading-[1.6] text-text-secondary break-words">
          <HighlightedText text={snippet} terms={matchedTerms} />
        </p>

        {entry.tags && entry.tags.length > 0 && (
          <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
            {entry.tags.map((tag) => (
              <Badge key={tag} variant="secondary">
                #<HighlightedText text={tag} terms={matchedTerms} />
              </Badge>
            ))}
          </div>
        )}
      </Link>
    </article>
  );
}

interface SearchEntriesViewProps {
  entries: JournalEntry[];
  rawEntries: LocalJournalEntry[];
}

export function SearchEntriesView({
  entries,
  rawEntries,
}: SearchEntriesViewProps) {
  const [query, setQuery] = React.useState("");
  const [debouncedQuery, setDebouncedQuery] = React.useState("");
  const [filters, setFilters] = React.useState<JournalFilterCriteria>(
    EMPTY_JOURNAL_FILTERS
  );

  // Re-indexes only when Dexie `rawEntries` change (never on search keystrokes)
  const searchIndex = React.useMemo(() => {
    const idx = new JournalSearchIndex();
    idx.syncEntries(rawEntries);
    return idx;
  }, [rawEntries]);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const availableTags = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      for (const tag of entry.tags ?? []) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [entries]);

  const availableMonths = React.useMemo(
    () => extractAvailableMonths(entries),
    [entries]
  );

  const hits = React.useMemo(
    () =>
      searchAndFilterEntries({
        index: searchIndex,
        entries,
        query: debouncedQuery,
        filters,
      }),
    [searchIndex, entries, debouncedQuery, filters]
  );

  const hasQuery = debouncedQuery.trim().length > 0;
  const activeFilterCount = countActiveFilters(filters);

  return (
    <div className="flex flex-col gap-7">
      <header className="flex flex-col gap-1.5">
        <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[34px]">
          Search
        </h1>
        <p className="text-[15px] leading-relaxed text-text-secondary">
          Instant offline full-text search across titles, notes, tags, and
          locations.
        </p>
      </header>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="journal-search-input"
          className="text-sm font-medium text-foreground"
        >
          Search journal entries
        </label>
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-3.5 size-4 text-text-muted"
            aria-hidden="true"
          />
          <Input
            id="journal-search-input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search titles, full entry text, #tags, or places…"
            className="pl-10 pr-12"
          />
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => {
                setQuery("");
                setDebouncedQuery("");
              }}
              aria-label="Clear search query"
              className="absolute right-1.5"
            >
              <X />
            </Button>
          )}
        </div>
        <p className="text-xs text-text-muted" role="status">
          {hits.length} {hits.length === 1 ? "result" : "results"}
          {hasQuery ? ` for “${debouncedQuery.trim()}”` : ""}
          {activeFilterCount > 0 ? " (filtered)" : ""}. Indexed locally on this
          device.
        </p>
      </div>

      {entries.length > 0 && (
        <JournalFilters
          filters={filters}
          onChange={setFilters}
          availableTags={availableTags}
          availableMonths={availableMonths}
          totalCount={entries.length}
          filteredCount={hits.length}
        />
      )}

      {hits.length === 0 ? (
        <EmptyState
          icon={Search}
          title={
            hasQuery || activeFilterCount > 0
              ? "No matching entries found"
              : "Nothing to search yet"
          }
          description={
            hasQuery || activeFilterCount > 0
              ? "Try a shorter keyword, check spelling, or clear active search and filters."
              : "Write your first journal entry and you will be able to search titles, notes, tags, and locations offline."
          }
          actionLabel="New entry"
          actionHref="/journal/new"
          secondaryActionLabel={
            hasQuery || activeFilterCount > 0
              ? "Clear search & filters"
              : undefined
          }
          onSecondaryAction={
            hasQuery || activeFilterCount > 0
              ? () => {
                  setQuery("");
                  setDebouncedQuery("");
                  setFilters({ ...EMPTY_JOURNAL_FILTERS });
                }
              : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-3.5">
          {hits.map((hit) =>
            hasQuery ? (
              <SearchResultCard key={hit.entry.id} hit={hit} />
            ) : (
              <EntryPreviewCard key={hit.entry.id} entry={hit.entry} />
            )
          )}
        </div>
      )}
    </div>
  );
}

export function SearchWorkspace() {
  const { entries, rawEntries, isLoading } = useEntries();

  if (isLoading) {
    return (
      <div aria-label="Loading search" className="flex flex-col gap-6">
        <div className="h-10 w-36 rounded-md bg-secondary" />
        <div className="h-11 w-full rounded-lg bg-secondary" />
      </div>
    );
  }

  return <SearchEntriesView entries={entries} rawEntries={rawEntries} />;
}
