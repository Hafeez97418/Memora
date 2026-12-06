import { format, parseISO } from "date-fns";

export function formatEntryDate(isoDate: string): string {
  try {
    return format(parseISO(isoDate), "MMMM d, yyyy");
  } catch {
    return isoDate;
  }
}

export function formatEntryShortDate(isoDate: string): string {
  try {
    return format(parseISO(isoDate), "MMM d, yyyy");
  } catch {
    return isoDate;
  }
}

export function formatLastEdited(isoDateTime?: string): string | null {
  if (!isoDateTime) return null;
  try {
    return format(parseISO(isoDateTime), "MMM d, h:mm a");
  } catch {
    return isoDateTime;
  }
}
