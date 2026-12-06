"use client";

import { AlertCircle, HardDrive, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SaveStatus } from "@/lib/types/journal";
import { Button } from "@/components/ui/button";

interface SaveIndicatorProps {
  status: SaveStatus;
  errorMessage?: string | null;
  onRetry?: () => void;
  className?: string;
}

export function SaveIndicator({
  status,
  errorMessage,
  onRetry,
  className,
}: SaveIndicatorProps) {
  if (status === "idle") {
    return (
      <span
        role="status"
        aria-live="polite"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md bg-secondary px-2.5 py-1 text-xs font-medium text-text-muted",
          className
        )}
      >
        <HardDrive className="size-3.5 shrink-0" aria-hidden="true" />
        <span>Draft</span>
      </span>
    );
  }

  if (status === "saving") {
    return (
      <span
        role="status"
        aria-live="polite"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md bg-status-pending-soft px-2.5 py-1 text-xs font-medium text-status-pending",
          className
        )}
      >
        <RefreshCw
          className="size-3.5 shrink-0 motion-safe:animate-spin"
          aria-hidden="true"
        />
        <span>Saving...</span>
      </span>
    );
  }

  if (status === "save_failed") {
    return (
      <div
        role="alert"
        className={cn(
          "inline-flex flex-wrap items-center gap-2 rounded-md bg-status-failed-soft px-2.5 py-1 text-xs font-medium text-status-failed",
          className
        )}
      >
        <span className="inline-flex items-center gap-1.5">
          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Save failed</span>
        </span>
        {errorMessage && (
          <span className="sr-only">{errorMessage}</span>
        )}
        {onRetry && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onRetry}
            className="h-6 min-h-6 px-2 text-xs text-status-failed hover:bg-destructive/15 hover:text-status-failed"
          >
            Retry
          </Button>
        )}
      </div>
    );
  }

  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md bg-status-info-soft px-2.5 py-1 text-xs font-medium text-status-info",
        className
      )}
    >
      <HardDrive className="size-3.5 shrink-0" aria-hidden="true" />
      <span>Saved locally</span>
    </span>
  );
}
