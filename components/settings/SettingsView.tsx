"use client";

import { HardDrive, Lock, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { useHydrated } from "@/lib/hooks/use-hydrated";

export function SettingsView() {
  const { resolvedTheme, setTheme } = useTheme();
  const hydrated = useHydrated();

  const currentTheme = hydrated ? resolvedTheme : "light";

  return (
    <div className="flex flex-col gap-9">
      <header className="flex flex-col gap-1.5">
        <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[34px]">
          Settings
        </h1>
        <p className="text-[15px] leading-relaxed text-text-secondary">
          Manage your notebook appearance, privacy defaults, and local storage
          preferences.
        </p>
      </header>

      {/* Profile section */}
      <section
        aria-labelledby="profile-settings-heading"
        className="flex flex-col gap-4"
      >
        <h2
          id="profile-settings-heading"
          className="font-serif text-[22px] font-medium text-foreground"
        >
          Profile
        </h2>
        <div className="flex items-center gap-4 rounded-[10px] border border-border bg-surface p-5">
          <Avatar className="size-12 shrink-0">
            <AvatarFallback className="bg-accent text-base font-medium text-accent-foreground">
              EB
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-base font-semibold text-foreground">
              Elena Brooks
            </p>
            <p className="text-sm text-text-secondary">
              Local workspace profile &middot; Account sync arrives in Phase 4
            </p>
          </div>
        </div>
      </section>

      <Separator />

      {/* Appearance section */}
      <section
        aria-labelledby="appearance-settings-heading"
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <h2
            id="appearance-settings-heading"
            className="font-serif text-[22px] font-medium text-foreground"
          >
            Appearance
          </h2>
          <p className="text-sm text-text-secondary">
            Choose between warm paper light mode and quiet low-light reading
            mode.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setTheme("light")}
            aria-pressed={currentTheme === "light"}
            className={cn(
              "flex min-h-11 items-start gap-3.5 rounded-[10px] border p-4 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              currentTheme === "light"
                ? "border-primary bg-accent/60"
                : "border-border bg-surface hover:border-border-strong hover:bg-surface-hover/40"
            )}
          >
            <Sun
              className="mt-0.5 size-5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">
                Warm paper (Light)
              </span>
              <span className="text-xs leading-relaxed text-text-secondary">
                Cream background with warm white writing paper and evergreen
                accents.
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTheme("dark")}
            aria-pressed={currentTheme === "dark"}
            className={cn(
              "flex min-h-11 items-start gap-3.5 rounded-[10px] border p-4 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              currentTheme === "dark"
                ? "border-primary bg-accent/60"
                : "border-border bg-surface hover:border-border-strong hover:bg-surface-hover/40"
            )}
          >
            <Moon
              className="mt-0.5 size-5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">
                Evening slate (Dark)
              </span>
              <span className="text-xs leading-relaxed text-text-secondary">
                Deep evergreen-tinted charcoal surfaces for low-light writing.
              </span>
            </div>
          </button>
        </div>
      </section>

      <Separator />

      {/* Privacy & offline defaults */}
      <section
        aria-labelledby="privacy-settings-heading"
        className="flex flex-col gap-4"
      >
        <h2
          id="privacy-settings-heading"
          className="font-serif text-[22px] font-medium text-foreground"
        >
          Privacy &amp; offline notebook
        </h2>

        <div className="flex flex-col divide-y divide-border rounded-[10px] border border-border bg-surface">
          <div className="flex items-start gap-3.5 p-5">
            <Lock
              className="mt-0.5 size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">
                Default entry visibility: Private — Only Me
              </p>
              <p className="text-sm leading-relaxed text-text-secondary">
                Every newly created entry starts private. Local PIN/passphrase
                lock and authentication controls will be enabled in Phase 4.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5 p-5">
            <HardDrive
              className="mt-0.5 size-4 shrink-0 text-status-synced"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">
                Offline-first local storage (Active)
              </p>
              <p className="text-sm leading-relaxed text-text-secondary">
                Entries and compressed photos are saved directly in your
                browser&apos;s IndexedDB via Dexie.js so you can write, edit,
                and browse without an internet connection. Cloud synchronization
                arrives in Phase 6.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
