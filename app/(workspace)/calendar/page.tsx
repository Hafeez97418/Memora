import type { Metadata } from "next";
import { MOCK_JOURNAL_ENTRIES } from "@/lib/mock-entries";
import { JournalCalendarView } from "@/components/calendar/JournalCalendarView";

export const metadata: Metadata = {
  title: "Calendar",
};

export default function CalendarPage() {
  return <JournalCalendarView entries={MOCK_JOURNAL_ENTRIES} />;
}
