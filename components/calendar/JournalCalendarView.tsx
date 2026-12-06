"use client";

import * as React from "react";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { JournalEntry } from "@/lib/types/journal";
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
  const [monthOffset, setMonthOffset] = React.useState(0);
  const [selectedDate, setSelectedDate] = React.useState<string | null>(null);

  const currentMonth = React.useMemo(() => {
    const base = hydrated ? new Date() : new Date(2026, 0, 1);
    const firstOfMonth = new Date(base.getFullYear(), base.getMonth(), 1);
    return addMonths(firstOfMonth, monthOffset);
  }, [hydrated, monthOffset]);

  const entriesByDate = React.useMemo(() => {
    const map = new Map<string, JournalEntry[]>();
    for (const entry of entries) {
      const existing = map.get(entry.entryDate) ?? [];
      existing.push(entry);
      map.set(entry.entryDate, existing);
    }
    return map;
  }, [entries]);

  const calendarDays = React.useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const gridStart = startOfWeek(monthStart);
    const gridEnd = endOfWeek(monthEnd);
    return eachDayOfInterval({ start: gridStart, end: gridEnd });
  }, [currentMonth]);

  const monthKey = format(currentMonth, "yyyy-MM");
  const visibleEntries = React.useMemo(() => {
    if (selectedDate) {
      return entriesByDate.get(selectedDate) ?? [];
    }
    return entries.filter((entry) => entry.entryDate.startsWith(monthKey));
  }, [entries, entriesByDate, monthKey, selectedDate]);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1.5">
        <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[34px]">
          Calendar
        </h1>
        <p className="text-[15px] leading-relaxed text-text-secondary">
          Browse your journal quietly by date. Marked days contain saved
          entries.
        </p>
      </header>

      <section
        aria-label="Monthly calendar"
        className="flex flex-col gap-4 rounded-[10px] border border-border bg-surface p-4 sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-serif text-xl font-medium text-foreground">
            {format(currentMonth, "MMMM yyyy")}
          </h2>

          <div className="flex items-center gap-1">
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

          {calendarDays.map((day) => {
            const iso = format(day, "yyyy-MM-dd");
            const inMonth = isSameMonth(day, currentMonth);
            const hasEntry = entriesByDate.has(iso);
            const isSelected = selectedDate === iso;

            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedDate(isSelected ? null : iso)}
                aria-pressed={isSelected}
                aria-label={`${format(day, "MMMM d, yyyy")}${hasEntry ? ", has journal entry" : ""}`}
                className={cn(
                  "relative flex min-h-11 flex-col items-center justify-center rounded-lg text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  !inMonth && "text-text-muted/50",
                  inMonth && "text-foreground hover:bg-surface-hover",
                  isSelected &&
                    "bg-accent font-medium text-accent-foreground ring-1 ring-primary/35 hover:bg-accent"
                )}
              >
                <span>{format(day, "d")}</span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 size-1.5 rounded-full",
                    hasEntry ? "bg-primary" : "bg-transparent"
                  )}
                />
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
              ? `Entries on ${selectedDate}`
              : `Entries in ${format(currentMonth, "MMMM yyyy")}`}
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
            title="No entries for this date"
            description="Select a highlighted day on the calendar or start writing a new note."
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
      <div
        aria-label="Loading calendar"
        className="flex flex-col gap-6"
      >
        <div className="h-10 w-40 rounded-md bg-secondary" />
        <div className="h-72 w-full rounded-[10px] border border-border bg-surface/70" />
      </div>
    );
  }

  return <JournalCalendarView entries={entries} />;
}
