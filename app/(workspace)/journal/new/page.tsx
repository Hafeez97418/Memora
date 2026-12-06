import type { Metadata } from "next";
import { NewEntryWorkspace } from "@/components/journal/EntryWorkspace";

export const metadata: Metadata = {
  title: "New Entry",
};

export default function NewEntryPage() {
  return <NewEntryWorkspace />;
}
