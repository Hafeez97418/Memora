"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  Eye,
  Lock,
  PenLine,
  Users,
} from "lucide-react";
import type { JournalEntry, LocalTimelineRecord } from "@/lib/types/journal";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EntryPreviewCard } from "./EntryPreviewCard";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { JournalFilters } from "@/components/tags/JournalFilters";
import { TagManager } from "@/components/tags/TagManager";
import { ExportDialog } from "@/components/export/ExportDialog";
import {
  PERSONAL_TIMELINE_SELECTION,
  useOptionalTimelines,
} from "@/components/timelines/TimelineProvider";

interface JournalFeedProps {
  entries: JournalEntry[];
  activeTimeline?: LocalTimelineRecord | null;
}

function formatRoleBadge(role: string): string {
  if (role === "owner") return "Owner";
  if (role === "contributor") return "Contributor";
  return "Viewer";
}

export function JournalFeed({
  entries,
  activeTimeline = null,
}: JournalFeedProps) {
  const hydrated = useHydrated();
  const timelinesCtx = useOptionalTimelines();
  const [filters, setFilters] = React.useState<JournalFilterCriteria>(
    EMPTY_JOURNAL_FILTERS
  );
  const [visibleLimit, setVisibleLimit] = React.useState(
    DEFAULT_FEED_PAGE_SIZE
  );

  const isShared = Boolean(activeTimeline && !activeTimeline.is_personal);
  const isRevoked = Boolean(activeTimeline?.access_revoked);
  const isReadOnlyTimeline =
    isShared && (isRevoked || activeTimeline?.role === "viewer");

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
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[34px]">
              {isShared ? activeTimeline?.title : "My journal"}
            </h1>
            {isShared && activeTimeline && (
              <Badge
                variant={isRevoked ? "destructive" : "accent"}
                className="gap-1"
              >
                <Users className="size-3" aria-hidden="true" />
                <span>
                  {isRevoked
                    ? "Access revoked"
                    : formatRoleBadge(activeTimeline.role)}
                </span>
              </Badge>
            )}
          </div>
          <p className="text-[15px] leading-relaxed text-text-secondary">
            {isShared && activeTimeline?.description
              ? `${activeTimeline.description} · `
              : ""}
            {sortedEntries.length}{" "}
            {sortedEntries.length === 1 ? "entry" : "entries"} in reverse
            chronological order. Works offline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          {isShared && timelinesCtx && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                timelinesCtx.selectTimeline(PERSONAL_TIMELINE_SELECTION)
              }
            >
              <Lock data-icon="inline-start" />
              <span>Personal journal</span>
            </Button>
          )}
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
          {isReadOnlyTimeline ? (
            <Badge
              variant="secondary"
              className="inline-flex min-h-9 items-center gap-1.5 px-3 text-xs"
            >
              <Eye className="size-3.5" aria-hidden="true" />
              <span>{isRevoked ? "Local read-only" : "Read-only (Viewer)"}</span>
            </Badge>
          ) : (
            <Button
              render={<Link href="/journal/new" />}
              nativeButton={false}
              className="w-full sm:w-auto"
            >
              <PenLine data-icon="inline-start" />
              <span>{isShared ? "New shared entry" : "New entry"}</span>
            </Button>
          )}
        </div>
      </header>

      {isShared && isRevoked && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-destructive/30 bg-status-failed-soft px-4 py-3 text-sm text-status-failed"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-0.5">
              <p className="font-medium">
                Your access to this shared timeline has been revoked
              </p>
              <p className="text-xs leading-relaxed">
                New sync updates are disabled. Any entries already saved on this
                device remain available here in read-only mode so you never lose
                offline copies.
              </p>
            </div>
          </div>
          <Button
            render={<Link href="/shared" />}
            nativeButton={false}
            variant="outline"
            size="sm"
          >
            Shared Timelines
          </Button>
        </div>
      )}

      {isShared && !isRevoked && activeTimeline?.role === "viewer" && (
        <div className="flex items-center gap-2.5 rounded-[10px] border border-border bg-secondary/45 px-4 py-3 text-xs text-text-secondary">
          <Eye className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
          <span>
            You have <strong className="font-medium text-foreground">Viewer</strong>{" "}
            access on this timeline. You can read entries and view photographs,
            but creating or editing entries is disabled.
          </span>
        </div>
      )}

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
              : isShared
                ? "No entries in this shared timeline yet"
                : "Your journal is empty"
          }
          description={
            activeFilterCount > 0
              ? "Try adjusting or clearing active filters to view all entries."
              : isReadOnlyTimeline
                ? "Entries written by the timeline owner or contributors will appear here after syncing."
                : isShared
                  ? "Write the first shared memory for collaborators in this timeline."
                  : "Start your first private note. Everything you write is stored locally first."
          }
          actionLabel={isReadOnlyTimeline ? undefined : "New entry"}
          actionHref={isReadOnlyTimeline ? undefined : "/journal/new"}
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
                Show more entries (
                {filteredEntries.length - paginatedEntries.length} remaining)
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
