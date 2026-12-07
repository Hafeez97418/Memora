"use client";

import * as React from "react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { JournalEntry } from "@/lib/types/journal";
import {
  buildCalendarMonthGrid,
  getTodayLocalIsoDate,
  indexEntriesByCalendarDate,
  parseLocalIsoDate,
  shiftCalendarMonth,
} from "@/lib/journal/calendar-service";
import { formatEntryDate } from "@/lib/utils/date";
import { Button } from "@/components/ui/button";
import { EntryPreviewCard } from "@/components/journal/EntryPreviewCard";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { useEntries } from "@/lib/hooks/use-entries";
import { useHydrated } from "@/lib/hooks/use-hydrated";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface JournalCalendarViewProps {
  entries: JournalEntry[];
}

export function JournalCalendarView({ entries }: JournalCalendarViewProps) {
  const hydrated = useHydrated();
  const todayIso = hydrated ? getTodayLocalIsoDate() : "2026-01-01";
  const todayParts = React.useMemo(() => {
    const parsed = parseLocalIsoDate(todayIso);
    return parsed
      ? { year: parsed.getFullYear(), monthIndex: parsed.getMonth() }
      : { year: 2026, monthIndex: 0 };
  }, [todayIso]);

  const [monthOffset, setMonthOffset] = React.useState(0);
  const [selectedDate, setSelectedDate] = React.useState<string | null>(null);

  const viewedMonth = React.useMemo(
    () =>
      shiftCalendarMonth(todayParts.year, todayParts.monthIndex, monthOffset),
    [todayParts.year, todayParts.monthIndex, monthOffset]
  );

  const monthModel = React.useMemo(
    () =>
      buildCalendarMonthGrid(viewedMonth.year, viewedMonth.monthIndex, todayIso),
    [viewedMonth.year, viewedMonth.monthIndex, todayIso]
  );

  const entriesByDate = React.useMemo(
    () => indexEntriesByCalendarDate(entries),
    [entries]
  );

  const visibleEntries = React.useMemo(() => {
    if (selectedDate) {
      return entriesByDate.get(selectedDate) ?? [];
    }
    return entries.filter((entry) =>
      entry.entryDate.startsWith(monthModel.monthKey)
    );
  }, [entries, entriesByDate, monthModel.monthKey, selectedDate]);

  const handleJumpToday = () => {
    setMonthOffset(0);
    setSelectedDate(todayIso);
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1.5">
        <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[34px]">
          Calendar
        </h1>
        <p className="text-[15px] leading-relaxed text-text-secondary">
          Browse your journal quietly by calendar date. Marked days show saved
          entry counts.
        </p>
      </header>

      <section
        aria-label="Monthly calendar"
        className="flex flex-col gap-4 rounded-[10px] border border-border bg-surface p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-xl font-medium text-foreground">
            {monthModel.monthLabel}
          </h2>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleJumpToday}
            >
              Today
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => {
                setMonthOffset((prev) => prev - 1);
                setSelectedDate(null);
              }}
            >
              <ChevronLeft />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => {
                setMonthOffset((prev) => prev + 1);
                setSelectedDate(null);
              }}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="py-2 text-xs font-medium text-text-muted"
            >
              {day}
            </div>
          ))}

          {monthModel.days.map((cell) => {
            const dayEntries = entriesByDate.get(cell.isoDate);
            const entryCount = dayEntries?.length ?? 0;
            const hasEntry = entryCount > 0;
            const isSelected = selectedDate === cell.isoDate;

            return (
              <button
                key={cell.isoDate}
                type="button"
                onClick={() =>
                  setSelectedDate(isSelected ? null : cell.isoDate)
                }
                aria-pressed={isSelected}
                aria-label={`${formatEntryDate(cell.isoDate)}${cell.isToday ? " (Today)" : ""}${hasEntry ? `, ${entryCount} ${entryCount === 1 ? "entry" : "entries"}` : ""}`}
                className={cn(
                  "relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  !cell.inCurrentMonth && "text-text-muted/45",
                  cell.inCurrentMonth &&
                    "text-foreground hover:bg-surface-hover",
                  cell.isToday &&
                    !isSelected &&
                    "border border-primary/50 bg-accent/35 font-semibold text-foreground",
                  isSelected &&
                    "bg-accent font-semibold text-accent-foreground ring-1 ring-primary/45 hover:bg-accent"
                )}
              >
                <span className="leading-none">{cell.dayOfMonth}</span>
                {hasEntry ? (
                  <span
                    className={cn(
                      "inline-flex items-center justify-center rounded-full px-1.5 text-[10px] font-medium leading-4",
                      isSelected
                        ? "bg-primary text-primary-foreground"
                        : "bg-primary/15 text-primary"
                    )}
                  >
                    {entryCount}
                  </span>
                ) : (
                  <span aria-hidden="true" className="h-4" />
                )}
              </button>
            );
          })}
        </div>
      </section>

      <section
        aria-labelledby="calendar-entries-heading"
        className="flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="calendar-entries-heading"
            className="font-serif text-xl font-medium text-foreground"
          >
            {selectedDate
              ? `Entries on ${formatEntryDate(selectedDate)}`
              : `Entries in ${monthModel.monthLabel}`}
          </h2>

          {selectedDate && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedDate(null)}
            >
              Show whole month
            </Button>
          )}
        </div>

        {visibleEntries.length === 0 ? (
          <EmptyState
            icon={CalendarIcon}
            title={
              selectedDate
                ? "No entries for this date"
                : `No entries in ${monthModel.monthLabel}`
            }
            description="Select a day with saved entries on the calendar or write a new reflection."
            actionLabel="New entry"
            actionHref="/journal/new"
            secondaryActionLabel={selectedDate ? "Show whole month" : undefined}
            onSecondaryAction={
              selectedDate ? () => setSelectedDate(null) : undefined
            }
          />
        ) : (
          <div className="flex flex-col gap-3.5">
            {visibleEntries.map((entry) => (
              <EntryPreviewCard key={entry.id} entry={entry} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function CalendarWorkspace() {
  const { entries, isLoading } = useEntries();

  if (isLoading) {
    return (
      <div aria-label="Loading calendar" className="flex flex-col gap-6">
        <div className="h-10 w-40 rounded-md bg-secondary" />
        <div className="h-72 w-full rounded-[10px] border border-border bg-surface/70" />
      </div>
    );
  }

  return <JournalCalendarView entries={entries} />;
}
