"use client";

import { AlertCircle } from "lucide-react";
import { useEntries } from "@/lib/hooks/use-entries";
import { JournalFeed } from "./JournalFeed";

export function JournalWorkspace() {
  const { entries, isLoading, error } = useEntries();

  if (error) {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-[10px] border border-destructive/30 bg-status-failed-soft p-4 text-sm text-status-failed"
      >
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div className="flex flex-col gap-1">
          <p className="font-medium">Could not open your local journal</p>
          <p className="leading-relaxed">{error}</p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div
        aria-label="Loading journal entries"
        className="flex flex-col gap-6"
      >
        <div className="h-10 w-44 rounded-md bg-secondary" />
        <div className="h-28 w-full rounded-[10px] border border-border bg-surface/70" />
        <div className="h-28 w-full rounded-[10px] border border-border bg-surface/70" />
      </div>
    );
  }

  return <JournalFeed entries={entries} />;
}
