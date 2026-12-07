"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { applyServiceWorkerUpdate, usePwaState } from "@/lib/pwa/pwa-store";

/**
 * Non-blocking notice shown when a new app version is waiting. The update is applied
 * only when the user clicks "Update now"; open editors flush pending autosaves first.
 */
export function ServiceWorkerUpdateBanner() {
  const pwa = usePwaState();
  if (!pwa.updateAvailable) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[10px] border border-border bg-surface px-4 py-3 text-sm shadow-lg bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-5"
    >
      <div className="flex min-w-0 flex-col">
        <span className="font-medium text-foreground">
          A new version of Memora is ready
        </span>
        <span className="text-xs text-text-secondary">
          Your entries are saved on this device. Update when you&apos;re ready.
        </span>
      </div>
      <Button
        type="button"
        size="sm"
        disabled={pwa.isApplyingUpdate}
        onClick={() => void applyServiceWorkerUpdate()}
        className="shrink-0"
      >
        {pwa.isApplyingUpdate ? (
          <Loader2 className="motion-safe:animate-spin" data-icon="inline-start" />
        ) : (
          <RefreshCw data-icon="inline-start" />
        )}
        <span>{pwa.isApplyingUpdate ? "Saving…" : "Update now"}</span>
      </Button>
    </div>
  );
}
