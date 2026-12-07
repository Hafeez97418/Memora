"use client";

import { AlertCircle } from "lucide-react";
import { useEntries } from "@/lib/hooks/use-entries";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { RecentEntries } from "@/components/dashboard/RecentEntries";
import { JournalQuickInfo } from "@/components/dashboard/JournalQuickInfo";
import { LockSetupPrompt } from "@/components/security/LockSetupPrompt";
import { InstallMemoraCard } from "@/components/pwa/InstallMemoraCard";
import { Separator } from "@/components/ui/separator";

export function DashboardWorkspace() {
  const { entries, isLoading, error } = useEntries();
  const recentEntries = entries.slice(0, 10);

  return (
    <div className="flex flex-col gap-10">
      <DashboardHeader />

      <LockSetupPrompt />

      <InstallMemoraCard />

      <Separator />

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[10px] border border-destructive/30 bg-status-failed-soft p-4 text-sm text-status-failed"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <p className="font-medium">Local storage unavailable</p>
            <p className="leading-relaxed">{error}</p>
          </div>
        </div>
      ) : isLoading ? (
        <section
          aria-label="Loading recent entries"
          className="flex flex-col gap-3.5"
        >
          <div className="h-7 w-40 rounded-md bg-secondary" />
          <div className="h-28 w-full rounded-[10px] border border-border bg-surface/70" />
          <div className="h-28 w-full rounded-[10px] border border-border bg-surface/70" />
        </section>
      ) : (
        <RecentEntries entries={recentEntries} />
      )}

      <Separator />

      <JournalQuickInfo entries={entries} />
    </div>
  );
}
