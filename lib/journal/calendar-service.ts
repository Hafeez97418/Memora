import { format } from "date-fns";
import type { JournalEntry } from "@/lib/types/journal";

export interface CalendarDayCell {
  /** Local ISO calendar date `YYYY-MM-DD` */
  isoDate: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export interface CalendarMonthModel {
  year: number;
  /** 0-based month index (0 = January, 11 = December) */
  monthIndex: number;
  monthKey: string;
  monthLabel: string;
  daysInMonth: number;
  days: CalendarDayCell[];
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Formats a local Date instance as `YYYY-MM-DD` using local calendar fields
 * (never UTC `.toISOString().slice(0, 10)` which can shift dates near midnight).
 */
export function formatLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getTodayLocalIsoDate(): string {
  return formatLocalIsoDate(new Date());
}

/**
 * Parses a `YYYY-MM-DD` string strictly into a local midday Date so DST transitions
 * and UTC offsets can never shift the calendar day backward or forward.
 */
export function parseLocalIsoDate(isoDate: string): Date | null {
  const match = ISO_DATE_RE.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * Computes whole calendar days elapsed from `earlierIso` to `laterIso` (`later - earlier`)
 * purely in calendar coordinates (timezone-invariant).
 */
export function diffCalendarDays(laterIso: string, earlierIso: string): number {
  const a = parseLocalIsoDate(laterIso);
  const b = parseLocalIsoDate(earlierIso);
  if (!a || !b) return Number.NaN;

  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcA - utcB) / 86_400_000);
}

/**
 * Returns the exact number of days in `(year, monthIndex)` handling leap years
 * (e.g. Feb 2024 = 29, Feb 2026 = 28, Feb 2028 = 29).
 */
export function getDaysInCalendarMonth(
  year: number,
  monthIndex: number
): number {
  return new Date(year, monthIndex + 1, 0, 12, 0, 0, 0).getDate();
}

/**
 * Advances `(year, monthIndex)` by `deltaMonths`, handling year boundaries cleanly.
 */
export function shiftCalendarMonth(
  year: number,
  monthIndex: number,
  deltaMonths: number
): { year: number; monthIndex: number } {
  const shifted = new Date(year, monthIndex + deltaMonths, 1, 12, 0, 0, 0);
  return {
    year: shifted.getFullYear(),
    monthIndex: shifted.getMonth(),
  };
}

/**
 * Builds a complete Sunday–Saturday monthly calendar grid for `(year, monthIndex)`.
 */
export function buildCalendarMonthGrid(
  year: number,
  monthIndex: number,
  todayIso: string = getTodayLocalIsoDate()
): CalendarMonthModel {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const daysInMonth = getDaysInCalendarMonth(year, monthIndex);
  const leadingOffset = firstOfMonth.getDay(); // 0 (Sun) .. 6 (Sat)
  const totalCells = Math.ceil((leadingOffset + daysInMonth) / 7) * 7;

  const days: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const cellDate = new Date(
      year,
      monthIndex,
      1 - leadingOffset + i,
      12,
      0,
      0,
      0
    );
    const isoDate = formatLocalIsoDate(cellDate);
    days.push({
      isoDate,
      dayOfMonth: cellDate.getDate(),
      inCurrentMonth:
        cellDate.getFullYear() === year && cellDate.getMonth() === monthIndex,
      isToday: isoDate === todayIso,
    });
  }

  return {
    year,
    monthIndex,
    monthKey: `${year}-${String(monthIndex + 1).padStart(2, "0")}`,
    monthLabel: format(firstOfMonth, "MMMM yyyy"),
    daysInMonth,
    days,
  };
}

/**
 * Indexes journal entries strictly by `entry.entryDate` (`YYYY-MM-DD`),
 * preserving reverse-chronological secondary ordering within each day.
 */
export function indexEntriesByCalendarDate(
  entries: JournalEntry[]
): Map<string, JournalEntry[]> {
  const map = new Map<string, JournalEntry[]>();
  for (const entry of entries) {
    const key = entry.entryDate;
    const bucket = map.get(key) ?? [];
    bucket.push(entry);
    map.set(key, bucket);
  }
  for (const bucket of map.values()) {
    bucket.sort((a, b) =>
      (b.lastEditedAt ?? "").localeCompare(a.lastEditedAt ?? "")
    );
  }
  return map;
}
