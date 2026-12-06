"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, BookOpen } from "lucide-react";
import { useEntry } from "@/lib/hooks/use-entry";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useOptionalSync } from "@/components/sync/SyncProvider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { JournalEditor } from "./JournalEditor";

export function NewEntryWorkspace() {
  const hydrated = useHydrated();
  const [sessionId, setSessionId] = React.useState(0);

  // When Next.js <Activity> hides /journal/new on navigation away,
  // bump the key in cleanup so returning to /journal/new starts a fresh blank draft.
  React.useEffect(() => {
    return () => {
      setSessionId((prev) => prev + 1);
    };
  }, []);

  if (!hydrated) {
    return (
      <div className="mx-auto flex w-full max-w-[740px] flex-col gap-5">
        <div className="h-9 w-36 rounded-md bg-secondary" />
        <div className="flex flex-col gap-4 rounded-[10px] border border-border bg-surface p-6 sm:p-10">
          <div className="h-5 w-32 rounded-md bg-secondary" />
          <div className="h-9 w-2/3 rounded-md bg-secondary" />
          <div className="h-44 w-full rounded-md bg-secondary/60" />
        </div>
      </div>
    );
  }

  return (
    <JournalEditor
      key={sessionId}
      backHref="/dashboard"
      backLabel="Back to dashboard"
    />
  );
}

interface EntryWorkspaceProps {
  entryId?: string;
}

export function EntryWorkspace({ entryId }: EntryWorkspaceProps) {
  const hydrated = useHydrated();
  const sync = useOptionalSync();
  const resolutionNonce = sync?.lastResolutionNonce ?? 0;

  const resolvedEntryId = React.useMemo(() => {
    if (!hydrated) return null;
    // Prefer the real browser URL pathname so offline app-shell reloads always load the exact UUID
    const match = window.location.pathname.match(/^\/journal\/([^/]+)$/);
    const fromPath = match ? decodeURIComponent(match[1]) : null;
    if (fromPath && fromPath !== "__shell__" && fromPath !== "new") {
      return fromPath;
    }
    if (entryId && entryId !== "__shell__") {
      return entryId;
    }
    return null;
  }, [hydrated, entryId]);

  const { entry, attachments, isLoading, error } = useEntry(resolvedEntryId);

  if (isLoading) {
    return (
      <div className="mx-auto flex w-full max-w-[740px] flex-col gap-5">
        <div className="h-9 w-36 rounded-md bg-secondary" />
        <div className="flex flex-col gap-4 rounded-[10px] border border-border bg-surface p-6 sm:p-10">
          <div className="h-5 w-32 rounded-md bg-secondary" />
          <div className="h-9 w-2/3 rounded-md bg-secondary" />
          <div className="h-44 w-full rounded-md bg-secondary/60" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto flex w-full max-w-[740px] flex-col gap-5">
        <Button
          render={<Link href="/journal" />}
          nativeButton={false}
          variant="ghost"
          size="sm"
          className="-ml-2 w-fit text-text-secondary"
        >
          <ArrowLeft data-icon="inline-start" />
          Back to journal
        </Button>

        <div
          role="alert"
          className="flex items-start gap-3 rounded-[10px] border border-destructive/30 bg-status-failed-soft p-5 text-sm text-status-failed"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <p className="font-medium">Could not open this entry</p>
            <p className="leading-relaxed">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  if (!entry) {
    return (
      <div className="mx-auto flex w-full max-w-[740px] flex-col gap-5">
        <Button
          render={<Link href="/journal" />}
          nativeButton={false}
          variant="ghost"
          size="sm"
          className="-ml-2 w-fit text-text-secondary"
        >
          <ArrowLeft data-icon="inline-start" />
          Back to journal
        </Button>

        <EmptyState
          icon={BookOpen}
          title="Journal entry not found"
          description="This entry may have been deleted or does not exist in this browser's local notebook storage."
          actionLabel="Write a new entry"
          actionHref="/journal/new"
        />
      </div>
    );
  }

  return (
    <JournalEditor
      key={`${entry.id}-${resolutionNonce}`}
      initialEntry={entry}
      liveAttachments={attachments}
      backHref="/journal"
      backLabel="Back to journal"
    />
  );
}
