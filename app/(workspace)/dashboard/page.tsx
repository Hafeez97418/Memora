import type { Metadata } from "next";
import { MOCK_JOURNAL_ENTRIES } from "@/lib/mock-entries";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { RecentEntries } from "@/components/dashboard/RecentEntries";
import { JournalQuickInfo } from "@/components/dashboard/JournalQuickInfo";
import { Separator } from "@/components/ui/separator";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-10">
      <DashboardHeader userName="Elena" />

      <Separator />

      <RecentEntries entries={MOCK_JOURNAL_ENTRIES} />

      <Separator />

      <JournalQuickInfo entries={MOCK_JOURNAL_ENTRIES} />
    </div>
  );
}
