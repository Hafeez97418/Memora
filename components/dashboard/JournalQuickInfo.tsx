"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookText,
  Calendar,
  CloudAlert,
  CloudCheck,
  CloudOff,
  HardDrive,
  Lock,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import type { JournalEntry } from "@/lib/types/journal";
import { useOptionalSync } from "@/components/sync/SyncProvider";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { SyncStatus } from "@/components/journal/SyncStatus";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

interface JournalQuickInfoProps {
  entries: JournalEntry[];
}

const QUICK_LINKS = [
  {
    title: "My Journal",
    description: "Read your full chronological notebook and filter by tag.",
    href: "/journal",
    icon: BookText,
  },
  {
    title: "Calendar",
    description: "Revisit entries organized quietly by month and day.",
    href: "/calendar",
    icon: Calendar,
  },
  {
    title: "Shared Timelines",
    description: "Manage private-by-default sharing and contributor roles.",
    href: "/shared",
    icon: Users,
  },
  {
    title: "Search",
    description: "Find past notes, recipes, or tags across your journal.",
    href: "/search",
    icon: Search,
  },
];

function formatSyncTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function JournalQuickInfo({ entries }: JournalQuickInfoProps) {
  const hydrated = useHydrated();
  const sync = useOptionalSync();

  const phase = sync?.phase ?? "saved_locally";
  const pendingCount = sync?.pendingCount ?? 0;
  const failedCount =
    sync?.failedCount ??
    entries.filter((e) => e.syncStatus === "sync_failed").length;
  const conflictCount =
    sync?.conflictCount ??
    entries.filter((e) => e.syncStatus === "conflict").length;
  const localOnlyCount = entries.filter(
    (e) => e.syncStatus === "saved_locally" || e.syncStatus === "pending_sync"
  ).length;
  const lastSyncedLabel = hydrated ? formatSyncTime(sync?.lastSyncedAt ?? null) : null;

  let heading = "All journal entries are safely saved on this device";
  let detail =
    localOnlyCount > 0
      ? `${localOnlyCount} ${localOnlyCount === 1 ? "entry" : "entries"} saved locally. Sign in online to back up across devices.`
      : "Writing continues uninterrupted offline and syncs automatically when signed in.";
  let StatusIcon = HardDrive;
  let iconColor = "text-status-info";

  if (phase === "offline") {
    heading = "Working offline — local notebook is active";
    detail =
      pendingCount > 0
        ? `${pendingCount} queued ${pendingCount === 1 ? "change" : "changes"} will sync automatically once your connection returns.`
        : "Every edit is saved safely on this device and will synchronize when you reconnect.";
    StatusIcon = CloudOff;
    iconColor = "text-text-muted";
  } else if (phase === "conflict") {
    heading =
      conflictCount === 1
        ? "1 entry has a sync conflict"
        : `${conflictCount} entries have sync conflicts`;
    detail =
      "Both your local copy and the cloud copy have been preserved. Compare versions to choose what to keep.";
    StatusIcon = AlertTriangle;
    iconColor = "text-status-pending";
  } else if (phase === "sync_failed") {
    heading =
      failedCount === 1
        ? "1 change needs sync attention"
        : `${failedCount} changes need sync attention`;
    detail =
      sync?.lastError ||
      "Your local copy is intact. Retry synchronization when ready.";
    StatusIcon = CloudAlert;
    iconColor = "text-status-failed";
  } else if (phase === "syncing") {
    heading = "Synchronizing with cloud storage…";
    detail = "Pushing local edits and checking for updates from your other devices.";
    StatusIcon = RefreshCw;
    iconColor = "text-status-pending motion-safe:animate-spin";
  } else if (phase === "pending_sync") {
    heading =
      pendingCount === 1
        ? "1 local change waiting to sync"
        : `${pendingCount} local changes waiting to sync`;
    detail = sync?.isAuthenticated
      ? "Saved locally and queued for background synchronization."
      : "Saved locally. Sign in with Google to synchronize with cloud backup.";
    StatusIcon = HardDrive;
    iconColor = "text-status-pending";
  } else if (phase === "synced") {
    heading = "Synced across your devices";
    detail = lastSyncedLabel
      ? `Last synced at ${lastSyncedLabel}. Local copies remain available offline.`
      : "All local changes are acknowledged by cloud storage and available offline.";
    StatusIcon = CloudCheck;
    iconColor = "text-status-synced";
  }

  return (
    <section
      aria-labelledby="notebook-guide-heading"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-0.5">
        <h2
          id="notebook-guide-heading"
          className="font-serif text-[22px] leading-snug font-medium tracking-[-0.01em] text-foreground sm:text-[24px]"
        >
          Notebook guide
        </h2>
        <p className="text-sm text-text-secondary">
          Quick navigation and cloud synchronization overview.
        </p>
      </div>

      {/* Sync readiness strip — factual, calm, no decorative widgets */}
      <div className="flex flex-col gap-3 rounded-[10px] border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <StatusIcon
              className={`mt-0.5 size-4 shrink-0 ${iconColor}`}
              aria-hidden="true"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-foreground">{heading}</p>
                <SyncStatus status={phase} />
              </div>
              <p className="text-sm leading-relaxed text-text-secondary">
                {detail}
              </p>
            </div>
          </div>

          {sync && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {phase === "conflict" && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => sync.openConflictDialog()}
                >
                  Compare &amp; resolve
                </Button>
              )}

              {phase === "sync_failed" && sync.isOnline && sync.isAuthenticated && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={sync.isSyncing}
                  onClick={() => void sync.retryFailed()}
                >
                  <RefreshCw data-icon="inline-start" />
                  Retry sync
                </Button>
              )}

              {phase !== "conflict" &&
                phase !== "sync_failed" &&
                sync.isOnline &&
                sync.isAuthenticated && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={sync.isSyncing}
                    onClick={() => void sync.syncNow()}
                  >
                    <RefreshCw
                      data-icon="inline-start"
                      className={
                        sync.isSyncing ? "motion-safe:animate-spin" : undefined
                      }
                    />
                    {sync.isSyncing ? "Syncing…" : "Sync now"}
                  </Button>
                )}
            </div>
          )}
        </div>

        <Separator />

        <div className="flex items-center gap-2 text-xs text-text-muted">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          <span>
            New entries default to{" "}
            <strong className="font-medium text-text-secondary">
              Private — Only Me
            </strong>{" "}
            until you deliberately assign them to a shared timeline.
          </span>
        </div>
      </div>

      {/* Quiet quick navigation rows */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {QUICK_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex min-h-11 items-start gap-3.5 rounded-[10px] border border-border bg-surface p-4 transition-colors duration-150 outline-none hover:border-border-strong hover:bg-surface-hover/40 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md bg-secondary text-text-secondary transition-colors group-hover:bg-accent group-hover:text-accent-foreground">
                <Icon className="size-[18px]" aria-hidden="true" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-medium text-foreground group-hover:text-primary transition-colors">
                    {item.title}
                  </span>
                  <ArrowRight
                    className="size-4 shrink-0 text-text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden="true"
                  />
                </div>
                <p className="text-[13px] leading-relaxed text-text-secondary">
                  {item.description}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
