"use client";

import * as React from "react";
import { Filter, Image as ImageIcon, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EntryVisibility, SyncState } from "@/lib/types/journal";
import {
  EMPTY_JOURNAL_FILTERS,
  type JournalFilterCriteria,
} from "@/lib/tags/tag-types";
import { countActiveFilters } from "@/lib/tags/filter-entries";
import { Button } from "@/components/ui/button";

interface JournalFiltersProps {
  filters: JournalFilterCriteria;
  onChange: (next: JournalFilterCriteria) => void;
  availableTags: { name: string; count: number }[];
  availableMonths: { value: string; label: string }[];
  totalCount: number;
  filteredCount: number;
}

const SYNC_FILTER_OPTIONS: { value: "all" | SyncState; label: string }[] = [
  { value: "all", label: "All sync states" },
  { value: "synced", label: "Synced" },
  { value: "saved_locally", label: "Saved locally" },
  { value: "pending_sync", label: "Pending sync" },
  { value: "sync_failed", label: "Sync failed" },
  { value: "conflict", label: "Conflict" },
];

const VISIBILITY_OPTIONS: { value: "all" | EntryVisibility; label: string }[] = [
  { value: "all", label: "All" },
  { value: "private", label: "Private" },
  { value: "shared", label: "Shared" },
];

export function JournalFilters({
  filters,
  onChange,
  availableTags,
  availableMonths,
  totalCount,
  filteredCount,
}: JournalFiltersProps) {
  const [expanded, setExpanded] = React.useState(false);
  const activeCount = countActiveFilters(filters);

  const toggleTag = (tagName: string) => {
    const exists = filters.tags.includes(tagName);
    const nextTags = exists
      ? filters.tags.filter((t) => t !== tagName)
      : [...filters.tags, tagName];
    onChange({ ...filters, tags: nextTags });
  };

  const clearAll = () => {
    onChange({ ...EMPTY_JOURNAL_FILTERS });
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Primary quiet row: filter toggle, quick tag pills, clear action */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant={expanded || activeCount > 0 ? "secondary" : "outline"}
            size="sm"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="min-h-10 sm:min-h-9"
          >
            <Filter data-icon="inline-start" />
            <span>Filters</span>
            {activeCount > 0 && (
              <span className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground">
                {activeCount}
              </span>
            )}
          </Button>

          <button
            type="button"
            aria-pressed={filters.hasAttachments}
            onClick={() =>
              onChange({ ...filters, hasAttachments: !filters.hasAttachments })
            }
            className={cn(
              "inline-flex min-h-10 sm:min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              filters.hasAttachments
                ? "border-primary/35 bg-accent text-accent-foreground"
                : "border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-foreground"
            )}
          >
            <ImageIcon className="size-3.5" aria-hidden="true" />
            <span>With photos</span>
          </button>

          {availableTags.slice(0, 8).map((tag) => {
            const selected = filters.tags.includes(tag.name);
            return (
              <button
                key={tag.name}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleTag(tag.name)}
                className={cn(
                  "inline-flex min-h-10 sm:min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  selected
                    ? "border-primary/35 bg-accent text-accent-foreground"
                    : "border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-foreground"
                )}
              >
                <span>#{tag.name}</span>
                <span className="text-[11px] opacity-70">{tag.count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {activeCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearAll}
              className="text-text-secondary hover:text-foreground"
            >
              <RotateCcw data-icon="inline-start" />
              <span>Clear filters</span>
            </Button>
          )}
        </div>
      </div>

      {/* Collapsible detailed filter controls */}
      {expanded && (
        <div className="flex flex-col gap-4 rounded-[10px] border border-border bg-surface p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="filter-date-from"
                className="text-xs font-medium text-text-secondary"
              >
                From date
              </label>
              <input
                id="filter-date-from"
                type="date"
                value={filters.dateFrom}
                onChange={(e) =>
                  onChange({ ...filters, dateFrom: e.target.value, month: "" })
                }
                className="min-h-10 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="filter-date-to"
                className="text-xs font-medium text-text-secondary"
              >
                To date
              </label>
              <input
                id="filter-date-to"
                type="date"
                value={filters.dateTo}
                onChange={(e) =>
                  onChange({ ...filters, dateTo: e.target.value, month: "" })
                }
                className="min-h-10 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="filter-month"
                className="text-xs font-medium text-text-secondary"
              >
                Month
              </label>
              <select
                id="filter-month"
                value={filters.month}
                onChange={(e) =>
                  onChange({
                    ...filters,
                    month: e.target.value,
                    dateFrom: "",
                    dateTo: "",
                  })
                }
                className="min-h-10 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              >
                <option value="">All months</option>
                {availableMonths.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="filter-sync-state"
                className="text-xs font-medium text-text-secondary"
              >
                Sync status
              </label>
              <select
                id="filter-sync-state"
                value={filters.syncState}
                onChange={(e) =>
                  onChange({
                    ...filters,
                    syncState: e.target.value as "all" | SyncState,
                  })
                }
                className="min-h-10 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              >
                {SYNC_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-text-secondary">
                Visibility:
              </span>
              {VISIBILITY_OPTIONS.map((opt) => {
                const selected = filters.visibility === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      onChange({ ...filters, visibility: opt.value })
                    }
                    className={cn(
                      "inline-flex min-h-9 items-center rounded-md border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                      selected
                        ? "border-primary/35 bg-accent text-accent-foreground"
                        : "border-border bg-background text-text-secondary hover:bg-surface-hover hover:text-foreground"
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {availableTags.length > 8 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-text-secondary">
                  More tags:
                </span>
                {availableTags.slice(8).map((tag) => {
                  const selected = filters.tags.includes(tag.name);
                  return (
                    <button
                      key={tag.name}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleTag(tag.name)}
                      className={cn(
                        "inline-flex min-h-8 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors",
                        selected
                          ? "border-primary/35 bg-accent text-accent-foreground"
                          : "border-border bg-background text-text-secondary hover:bg-surface-hover"
                      )}
                    >
                      #{tag.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Active filter chips & factual count */}
      {activeCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
          <span>
            Showing <strong className="font-medium text-foreground">{filteredCount}</strong>{" "}
            of {totalCount} {totalCount === 1 ? "entry" : "entries"}
          </span>

          {filters.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => toggleTag(tag)}
              aria-label={`Remove tag filter ${tag}`}
              className="inline-flex items-center gap-1 rounded-md bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground hover:bg-accent/80"
            >
              <span>#{tag}</span>
              <X className="size-3" aria-hidden="true" />
            </button>
          ))}

          {filters.month && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, month: "" })}
              aria-label="Remove month filter"
              className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-foreground"
            >
              <span>Month: {filters.month}</span>
              <X className="size-3" aria-hidden="true" />
            </button>
          )}

          {(filters.dateFrom || filters.dateTo) && (
            <button
              type="button"
              onClick={() =>
                onChange({ ...filters, dateFrom: "", dateTo: "" })
              }
              aria-label="Remove date range filter"
              className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-foreground"
            >
              <span>
                {filters.dateFrom || "Any"} to {filters.dateTo || "Any"}
              </span>
              <X className="size-3" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
