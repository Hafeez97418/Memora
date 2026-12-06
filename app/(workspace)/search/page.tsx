import type { Metadata } from "next";
import { SearchWorkspace } from "@/components/search/SearchEntriesView";

export const metadata: Metadata = {
  title: "Search",
};

export default function SearchPage() {
  return <SearchWorkspace />;
}
