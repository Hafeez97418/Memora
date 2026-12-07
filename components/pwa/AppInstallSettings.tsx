"use client";

import { CheckCircle2, Monitor, Smartphone } from "lucide-react";
import { getInstallPlatform, usePwaState } from "@/lib/pwa/pwa-store";
import { InstallMemoraButton } from "./InstallMemoraButton";
import { IosInstallInstructions } from "./IosInstallInstructions";

/** Settings section describing the current install state for this browser. */
export function AppInstallSettings() {
  const pwa = usePwaState();
  const platform = getInstallPlatform(pwa);

  return (
    <section
      aria-labelledby="app-install-heading"
      className="flex flex-col gap-4"
    >
      <h2
        id="app-install-heading"
        className="font-serif text-[22px] font-medium text-foreground"
      >
        Install app
      </h2>

      <div
        data-install-platform={pwa.hydrated ? platform : "pending"}
        className="flex flex-col gap-3 rounded-[10px] border border-border bg-surface p-5"
      >
        {!pwa.hydrated ? (
          <p className="text-sm text-text-secondary">
            Checking installation support…
          </p>
        ) : platform === "installed" ? (
          <div className="flex items-start gap-3.5">
            <CheckCircle2
              className="mt-0.5 size-4 shrink-0 text-status-synced"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">
                {pwa.isStandalone
                  ? "Running as an installed app"
                  : "Memora was installed on this device"}
              </p>
              <p className="text-sm leading-relaxed text-text-secondary">
                Launch Memora from your home screen, dock, or app list. Entries
                saved on this device stay available offline.
              </p>
            </div>
          </div>
        ) : platform === "native" ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <Monitor
                className="mt-0.5 size-4 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1">
                <p className="text-sm font-medium text-foreground">
                  Install Memora on this device
                </p>
                <p className="text-sm leading-relaxed text-text-secondary">
                  Opens in its own window and launches even without a
                  connection. Installing is optional.
                </p>
              </div>
            </div>
            <InstallMemoraButton className="shrink-0" />
          </div>
        ) : platform === "ios" ? (
          <div className="flex items-start gap-3.5">
            <Smartphone
              className="mt-0.5 size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium text-foreground">
                Add Memora to your Home Screen
              </p>
              <IosInstallInstructions />
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3.5">
            <Monitor
              className="mt-0.5 size-4 shrink-0 text-text-muted"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">
                Install from your browser menu
              </p>
              <p className="text-sm leading-relaxed text-text-secondary">
                This browser hasn&apos;t offered an install prompt. Where
                supported, use the browser menu (for example{" "}
                <em>Install Memora</em>, <em>Add to Home screen</em>, or{" "}
                <em>Add to Dock</em>). Memora works fully in the browser either
                way.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
