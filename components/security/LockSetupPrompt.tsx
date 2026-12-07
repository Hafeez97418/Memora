"use client";

import * as React from "react";
import Link from "next/link";
import { Lock, X } from "lucide-react";
import {
  dismissLockSetupPrompt,
  isLockSetupPromptDismissed,
} from "@/lib/security/local-lock";
import { isIndexedDBAvailable } from "@/lib/db/database";
import { useUserSession } from "@/components/auth/UserSessionProvider";
import { Button } from "@/components/ui/button";
import { useAppLock } from "./AppLockProvider";

/**
 * Quiet, dismissible onboarding prompt offering newly signed-in users
 * the choice to set up or skip the local PIN/passphrase lock.
 */
export function LockSetupPrompt() {
  const { isOnlineAuthenticated, storageScope, isStorageReady } =
    useUserSession();
  const { summary, isLoading } = useAppLock();
  const [dismissed, setDismissed] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    if (!isStorageReady || !isIndexedDBAvailable()) return;

    isLockSetupPromptDismissed()
      .then((wasDismissed) => {
        if (active) setDismissed(wasDismissed);
      })
      .catch(() => {
        if (active) setDismissed(true);
      });

    return () => {
      active = false;
    };
  }, [storageScope, isStorageReady]);

  if (isLoading || summary.enabled || !isOnlineAuthenticated || dismissed) {
    return null;
  }

  const handleSkip = async () => {
    setDismissed(true);
    await dismissLockSetupPrompt().catch(() => {});
  };

  return (
    <aside
      aria-label="Local device lock setup"
      className="flex flex-col gap-3 rounded-[10px] border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
          <Lock className="size-4" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-medium text-foreground">
            Protect this notebook with a local PIN or passphrase?
          </p>
          <p className="text-xs leading-relaxed text-text-secondary">
            Optional on this device. You can set it up now or skip and enable it
            anytime in Settings.
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button
          render={<Link href="/settings#local-lock" />}
          nativeButton={false}
          size="sm"
        >
          Set up lock
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void handleSkip()}
        >
          Skip for now
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Dismiss lock setup prompt"
          onClick={() => void handleSkip()}
          className="hidden sm:inline-flex"
        >
          <X />
        </Button>
      </div>
    </aside>
  );
}
