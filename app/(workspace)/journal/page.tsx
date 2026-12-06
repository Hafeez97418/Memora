import type { Metadata } from "next";
import { JournalWorkspace } from "@/components/journal/JournalWorkspace";

export const metadata: Metadata = {
  title: "My Journal",
};

export default function JournalPage() {
  return <JournalWorkspace />;
}
