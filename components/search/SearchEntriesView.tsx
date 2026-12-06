"use client";

import * as React from "react";
import { Search, X } from "lucide-react";
import type { JournalEntry } from "@/lib/types/journal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EntryPreviewCard } from "@/components/journal/EntryPreviewCard";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { useEntries } from "@/lib/hooks/use-entries";

interface SearchEntriesViewProps {
  entries: JournalEntry[];
}

export function SearchEntriesView({ entries }: SearchEntriesViewProps) {
  const [query, setQuery] = React.useState("");

  const results = React.useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return entries;

    return entries.filter((entry) => {
      const inTitle = entry.title.toLowerCase().includes(normalized);
      const inExcerpt = entry.excerpt.toLowerCase().includes(normalized);
      const inTags = entry.tags?.some((tag) =>
        tag.toLowerCase().includes(normalized)
      );
      const inTimeline = entry.timelineName
        ?.toLowerCase()
        .includes(normalized);
      return inTitle || inExcerpt || Boolean(inTags) || Boolean(inTimeline);
    });
  }, [entries, query]);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1.5">
        <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[34px]">
          Search
        </h1>
        <p className="text-[15px] leading-relaxed text-text-secondary">
          Search across entry titles, excerpts, tags, and shared timelines.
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
            placeholder="Try 'morning', 'trail', 'family', or a tag..."
            className="pl-10 pr-12"
          />
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setQuery("")}
              aria-label="Clear search query"
              className="absolute right-1.5"
            >
              <X />
            </Button>
          )}
        </div>
        <p className="text-xs text-text-muted">
          Showing {results.length}{" "}
          {results.length === 1 ? "entry" : "entries"}
          {query.trim() ? ` matching “${query.trim()}”` : ""}.
        </p>
      </div>

      {results.length === 0 ? (
        <EmptyState
          icon={Search}
          title={query.trim() ? "No matching entries found" : "Nothing to search yet"}
          description={
            query.trim()
              ? `Nothing in your journal matched “${query.trim()}”. Try a broader word or clear the search.`
              : "Write your first journal entry and you will be able to search titles, notes, and tags here offline."
          }
          actionLabel="New entry"
          actionHref="/journal/new"
          secondaryActionLabel={query.trim() ? "Clear search" : undefined}
          onSecondaryAction={query.trim() ? () => setQuery("") : undefined}
        />
      ) : (
        <div className="flex flex-col gap-3.5">
          {results.map((entry) => (
            <EntryPreviewCard key={entry.id} entry={entry} />
          ))}
        </div>
      )}
    </div>
  );
}

export function SearchWorkspace() {
  const { entries, isLoading } = useEntries();

  if (isLoading) {
    return (
      <div aria-label="Loading search" className="flex flex-col gap-6">
        <div className="h-10 w-36 rounded-md bg-secondary" />
        <div className="h-11 w-full rounded-lg bg-secondary" />
      </div>
    );
  }

  return <SearchEntriesView entries={entries} />;
}
