"use client";

import * as React from "react";
import {
  AlertTriangle,
  Clock,
  CloudAlert,
  CloudCheck,
  CloudOff,
  HardDrive,
  Lock,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useOptionalSync } from "@/components/sync/SyncProvider";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface SidebarSyncStripProps {
  showLockButton: boolean;
  onLock: () => void;
  onAfterAction?: () => void;
  mobile?: boolean;
}

export function SidebarSyncStrip({
  showLockButton,
  onLock,
  onAfterAction,
  mobile = false,
}: SidebarSyncStripProps) {
  const sync = useOptionalSync();

  const phase = sync?.phase ?? "saved_locally";
  const pendingCount = sync?.pendingCount ?? 0;
  const failedCount = sync?.failedCount ?? 0;
  const conflictCount = sync?.conflictCount ?? 0;
  const isAuthenticated = sync?.isAuthenticated ?? false;
  const isSyncing = sync?.isSyncing ?? false;

  let label = "Saved locally";
  let Icon = HardDrive;
  let iconClass = "text-status-info";

  if (phase === "offline") {
    label =
      pendingCount > 0
        ? `Offline · ${pendingCount} queued`
        : "Offline · Local safe";
    Icon = CloudOff;
    iconClass = "text-text-muted";
  } else if (phase === "conflict") {
    label =
      conflictCount === 1 ? "1 sync conflict" : `${conflictCount} sync conflicts`;
    Icon = AlertTriangle;
    iconClass = "text-status-pending";
  } else if (phase === "syncing") {
    label = "Syncing notebook…";
    Icon = RefreshCw;
    iconClass = "text-status-pending motion-safe:animate-spin";
  } else if (phase === "sync_failed") {
    label =
      failedCount === 1 ? "1 sync failed" : `${failedCount} sync failed`;
    Icon = CloudAlert;
    iconClass = "text-status-failed";
  } else if (phase === "pending_sync") {
    label =
      pendingCount === 1 ? "1 pending sync" : `${pendingCount} pending sync`;
    Icon = Clock;
    iconClass = "text-status-pending";
  } else if (phase === "synced") {
    label = "Synced";
    Icon = CloudCheck;
    iconClass = "text-status-synced";
  }

  const handleAction = () => {
    if (!sync) return;
    if (phase === "conflict") {
      onAfterAction?.();
      sync.openConflictDialog();
      return;
    }
    if (phase === "sync_failed") {
      void sync.retryFailed();
      return;
    }
    if (isAuthenticated && sync.isOnline && !isSyncing) {
      void sync.syncNow();
    }
  };

  const canRunAction =
    Boolean(sync) &&
    (phase === "conflict" ||
      phase === "sync_failed" ||
      (isAuthenticated && sync?.isOnline && !isSyncing));

  const actionLabel =
    phase === "conflict"
      ? "Resolve sync conflict"
      : phase === "sync_failed"
        ? "Retry cloud sync"
        : "Sync now";

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-4 mb-3 flex items-center justify-between gap-2 rounded-md bg-secondary/75 px-3 py-2 text-xs text-text-secondary"
    >
      <span className="inline-flex min-w-0 items-center gap-2">
        <Icon className={cn("size-3.5 shrink-0", iconClass)} aria-hidden="true" />
        <span className="truncate font-medium text-foreground/90">{label}</span>
      </span>

      <div className="flex shrink-0 items-center gap-1">
        {canRunAction &&
          (mobile ? (
            <button
              type="button"
              onClick={handleAction}
              aria-label={actionLabel}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              {phase === "conflict" ? (
                <AlertTriangle
                  className="size-3.5 text-status-pending"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw
                  className={cn(
                    "size-3.5",
                    isSyncing && "motion-safe:animate-spin"
                  )}
                  aria-hidden="true"
                />
              )}
            </button>
          ) : (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={handleAction}
                    aria-label={actionLabel}
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  />
                }
              >
                {phase === "conflict" ? (
                  <AlertTriangle
                    className="size-3.5 text-status-pending"
                    aria-hidden="true"
                  />
                ) : (
                  <RefreshCw
                    className={cn(
                      "size-3.5",
                      isSyncing && "motion-safe:animate-spin"
                    )}
                    aria-hidden="true"
                  />
                )}
              </TooltipTrigger>
              <TooltipContent side="right">{actionLabel}</TooltipContent>
            </Tooltip>
          ))}

        {showLockButton &&
          (mobile ? (
            <button
              type="button"
              onClick={() => {
                onAfterAction?.();
                onLock();
              }}
              aria-label="Lock notebook now"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-text-secondary hover:bg-surface-hover hover:text-foreground"
            >
              <Lock className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onLock}
                    aria-label="Lock notebook now"
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  />
                }
              >
                <Lock className="size-3.5" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent side="right">Lock notebook</TooltipContent>
            </Tooltip>
          ))}
      </div>
    </div>
  );
}
