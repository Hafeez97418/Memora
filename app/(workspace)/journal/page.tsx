import type { Metadata } from "next";
import { MOCK_JOURNAL_ENTRIES } from "@/lib/mock-entries";
import { JournalFeed } from "@/components/journal/JournalFeed";

export const metadata: Metadata = {
  title: "My Journal",
};

export default function JournalPage() {
  return <JournalFeed entries={MOCK_JOURNAL_ENTRIES} />;
}
