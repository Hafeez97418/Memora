import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  Clock,
  CloudAlert,
  CloudCheck,
  CloudOff,
  HardDrive,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SyncState } from "@/lib/types/journal";
import type { GlobalSyncPhase } from "@/lib/sync/sync-types";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export type DisplaySyncStatus = SyncState | GlobalSyncPhase;

interface SyncStatusConfig {
  label: string;
  description: string;
  icon: LucideIcon;
  badgeClass: string;
  iconClass?: string;
}

const SYNC_STATUS_CONFIG: Record<DisplaySyncStatus, SyncStatusConfig> = {
  offline: {
    label: "Offline",
    description:
      "You are offline. Changes stay safely saved on this device until you reconnect.",
    icon: CloudOff,
    badgeClass: "bg-secondary text-text-secondary",
  },
  saved_locally: {
    label: "Saved locally",
    description: "Safely stored on this device. Will sync when connected.",
    icon: HardDrive,
    badgeClass: "bg-status-info-soft text-status-info",
  },
  pending_sync: {
    label: "Pending sync",
    description: "Saved locally and queued for cloud synchronization.",
    icon: Clock,
    badgeClass: "bg-status-pending-soft text-status-pending",
  },
  syncing: {
    label: "Syncing",
    description: "Synchronizing entry changes with cloud backup.",
    icon: RefreshCw,
    badgeClass: "bg-status-pending-soft text-status-pending",
    iconClass: "motion-safe:animate-spin",
  },
  synced: {
    label: "Synced",
    description: "Saved locally and acknowledged by cloud storage.",
    icon: CloudCheck,
    badgeClass: "bg-status-synced-soft text-status-synced",
  },
  sync_failed: {
    label: "Sync failed",
    description: "Local copy is safe, but cloud sync needs attention.",
    icon: CloudAlert,
    badgeClass: "bg-status-failed-soft text-status-failed",
  },
  conflict: {
    label: "Conflict",
    description:
      "This entry changed on another device. Compare versions to resolve safely.",
    icon: AlertTriangle,
    badgeClass: "bg-status-pending-soft text-status-pending",
  },
};

interface SyncStatusProps {
  status: DisplaySyncStatus;
  compact?: boolean;
  className?: string;
}

export function SyncStatus({
  status,
  compact = false,
  className,
}: SyncStatusProps) {
  const config = SYNC_STATUS_CONFIG[status] ?? SYNC_STATUS_CONFIG.saved_locally;
  const Icon = config.icon;

  if (compact) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              role="status"
              aria-label={`${config.label}: ${config.description}`}
              className={cn(
                "inline-flex size-6 shrink-0 items-center justify-center rounded-md",
                config.badgeClass,
                className
              )}
            />
          }
        >
          <Icon className={cn("size-3.5", config.iconClass)} aria-hidden="true" />
          <span className="sr-only">{config.label}</span>
        </TooltipTrigger>
        <TooltipContent side="top">
          <span className="font-medium">{config.label}</span> —{" "}
          {config.description}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <span
      role="status"
      aria-label={`${config.label}: ${config.description}`}
      title={config.description}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium leading-5 whitespace-nowrap",
        config.badgeClass,
        className
      )}
    >
      <Icon
        className={cn("size-3.5 shrink-0", config.iconClass)}
        aria-hidden="true"
      />
      <span>{config.label}</span>
    </span>
  );
}
