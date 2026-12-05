"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Filter } from "lucide-react";
import { cn } from "@/lib/utils";
import type { JournalEntry } from "@/lib/types/journal";
import { EntryPreviewCard } from "@/components/journal/EntryPreviewCard";
import { EmptyState } from "./EmptyState";

type DashboardFilter = "all" | "private" | "shared" | "attention";

const FILTER_OPTIONS: { value: DashboardFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "private", label: "Private" },
  { value: "shared", label: "Shared" },
  { value: "attention", label: "Sync status" },
];

interface RecentEntriesProps {
  entries: JournalEntry[];
}

export function RecentEntries({ entries }: RecentEntriesProps) {
  const [filter, setFilter] = React.useState<DashboardFilter>("all");

  const filteredEntries = React.useMemo(() => {
    switch (filter) {
      case "private":
        return entries.filter((entry) => entry.visibility === "private");
      case "shared":
        return entries.filter((entry) => entry.visibility === "shared");
      case "attention":
        return entries.filter((entry) => entry.syncStatus !== "synced");
      default:
        return entries;
    }
  }, [entries, filter]);

  return (
    <section aria-labelledby="recent-entries-heading" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2
            id="recent-entries-heading"
            className="font-serif text-[22px] leading-snug font-medium tracking-[-0.01em] text-foreground sm:text-[24px]"
          >
            Recent entries
          </h2>
          <p className="text-sm text-text-secondary">
            Your latest reflections and local drafts.
          </p>
        </div>

        <Link
          href="/journal"
          className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary transition-colors hover:bg-accent/60 hover:text-accent-hover focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 sm:ml-0"
        >
          <span>View all entries</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>

      {/* Subtle filter row when entries exist */}
      {entries.length > 0 && (
        <div
          role="tablist"
          aria-label="Filter recent entries"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FILTER_OPTIONS.map((option) => {
            const selected = filter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setFilter(option.value)}
                className={cn(
                  "inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  selected
                    ? "border-primary/30 bg-accent text-accent-foreground"
                    : "border-transparent bg-transparent text-text-secondary hover:bg-surface-hover hover:text-foreground"
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}

      {entries.length === 0 ? (
        <EmptyState />
      ) : filteredEntries.length === 0 ? (
        <EmptyState
          icon={Filter}
          title="No entries match this view"
          description="Try switching back to all entries or start a new note for today."
          actionLabel="New entry"
          actionHref="/journal/new"
          secondaryActionLabel="Show all entries"
          onSecondaryAction={() => setFilter("all")}
        />
      ) : (
        <div className="flex flex-col gap-3.5">
          {filteredEntries.map((entry) => (
            <EntryPreviewCard key={entry.id} entry={entry} />
          ))}
        </div>
      )}
    </section>
  );
}
