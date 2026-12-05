import type { Metadata } from "next";
import { MOCK_JOURNAL_ENTRIES } from "@/lib/mock-entries";
import { SearchEntriesView } from "@/components/search/SearchEntriesView";

export const metadata: Metadata = {
  title: "Search",
};

export default function SearchPage() {
  return <SearchEntriesView entries={MOCK_JOURNAL_ENTRIES} />;
}
