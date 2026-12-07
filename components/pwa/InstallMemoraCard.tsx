"use client";

import { Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getInstallPlatform, usePwaState } from "@/lib/pwa/pwa-store";
import { useInstallCardDismissed } from "@/lib/pwa/use-install-card-dismissal";
import { InstallMemoraButton } from "./InstallMemoraButton";
import { IosInstallInstructions } from "./IosInstallInstructions";

/**
 * Unobtrusive onboarding card. Appears only when installation is actually possible
 * (native prompt available, or iOS Safari Add to Home Screen) and the app is not
 * already installed. Dismissal snoozes it for 30 days.
 */
export function InstallMemoraCard() {
  const pwa = usePwaState();
  const { dismissed, dismiss } = useInstallCardDismissed();
  const platform = getInstallPlatform(pwa);

  if (!pwa.hydrated || dismissed) return null;
  if (platform !== "native" && platform !== "ios") return null;

  return (
    <section
      aria-labelledby="install-memora-heading"
      className="relative flex flex-col gap-3 rounded-[10px] border border-primary/25 bg-accent/40 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:p-5"
    >
      <div className="flex min-w-0 items-start gap-3 pr-8 sm:pr-0">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Smartphone className="size-4" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2
            id="install-memora-heading"
            className="font-serif text-lg font-medium leading-snug text-foreground"
          >
            Take Memora with you.
          </h2>
          <p className="text-sm leading-relaxed text-text-secondary">
            Install Memora for a dedicated app experience. Your journal stays
            accessible offline on this device.
          </p>
          {platform === "ios" && <IosInstallInstructions className="mt-2" />}
        </div>
      </div>

      {platform === "native" && (
        <div className="flex shrink-0 items-center gap-2 sm:pr-8">
          <InstallMemoraButton />
        </div>
      )}

      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={dismiss}
        aria-label="Dismiss install suggestion"
        className="absolute top-2.5 right-2.5 text-text-muted hover:text-foreground"
      >
        <X />
      </Button>
    </section>
  );
}
