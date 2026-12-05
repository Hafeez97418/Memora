import type { Metadata } from "next";
import { DraftEditorPreview } from "@/components/journal/DraftEditorPreview";

export const metadata: Metadata = {
  title: "New Entry",
};

export default function NewEntryPage() {
  return <DraftEditorPreview />;
}
