"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, PenLine } from "lucide-react";
import { cn } from "@/lib/utils";
import type { JournalEntry } from "@/lib/types/journal";
import { Button } from "@/components/ui/button";
import { EntryPreviewCard } from "./EntryPreviewCard";
import { EmptyState } from "@/components/dashboard/EmptyState";

interface JournalFeedProps {
  entries: JournalEntry[];
}

export function JournalFeed({ entries }: JournalFeedProps) {
  const [selectedTag, setSelectedTag] = React.useState<string | null>(null);
  const [showEmptyPreview, setShowEmptyPreview] = React.useState(false);

  const allTags = React.useMemo(() => {
    const tagSet = new Set<string>();
    for (const entry of entries) {
      entry.tags?.forEach((tag) => tagSet.add(tag));
    }
    return Array.from(tagSet).sort();
  }, [entries]);

  const visibleEntries = React.useMemo(() => {
    if (showEmptyPreview) return [];
    if (!selectedTag) return entries;
    return entries.filter((entry) => entry.tags?.includes(selectedTag));
  }, [entries, selectedTag, showEmptyPreview]);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[34px]">
            My journal
          </h1>
          <p className="text-[15px] leading-relaxed text-text-secondary">
            All personal entries in reverse chronological order.
          </p>
        </div>

        <Button
          render={<Link href="/journal/new" />}
          nativeButton={false}
          className="w-full sm:w-auto"
        >
          <PenLine data-icon="inline-start" />
          New entry
        </Button>
      </header>

      {/* Quiet tag filter bar */}
      {allTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowEmptyPreview(false);
              setSelectedTag(null);
            }}
            className={cn(
              "inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              !selectedTag && !showEmptyPreview
                ? "border-primary/30 bg-accent text-accent-foreground"
                : "border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-foreground"
            )}
          >
            All ({entries.length})
          </button>

          {allTags.map((tag) => {
            const active = selectedTag === tag && !showEmptyPreview;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  setShowEmptyPreview(false);
                  setSelectedTag(active ? null : tag);
                }}
                className={cn(
                  "inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  active
                    ? "border-primary/30 bg-accent text-accent-foreground"
                    : "border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-foreground"
                )}
              >
                #{tag}
              </button>
            );
          })}
        </div>
      )}

      {visibleEntries.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={
            selectedTag
              ? `No entries tagged #${selectedTag}`
              : "Your journal is empty"
          }
          description={
            selectedTag
              ? "Try clearing the active tag filter or start a new entry."
              : "Start your first private note. Everything you write is stored locally first."
          }
          actionLabel="New entry"
          actionHref="/journal/new"
          secondaryActionLabel={
            selectedTag || showEmptyPreview ? "Show all entries" : undefined
          }
          onSecondaryAction={
            selectedTag || showEmptyPreview
              ? () => {
                  setSelectedTag(null);
                  setShowEmptyPreview(false);
                }
              : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-3.5">
          {visibleEntries.map((entry) => (
            <EntryPreviewCard key={entry.id} entry={entry} />
          ))}
        </div>
      )}
    </div>
  );
}
