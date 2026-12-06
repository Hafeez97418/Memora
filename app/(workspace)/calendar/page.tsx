import type { Metadata } from "next";
import { CalendarWorkspace } from "@/components/calendar/JournalCalendarView";

export const metadata: Metadata = {
  title: "Calendar",
};

export default function CalendarPage() {
  return <CalendarWorkspace />;
}
