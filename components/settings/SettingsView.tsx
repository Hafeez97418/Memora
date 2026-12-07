"use client";

import Link from "next/link";
import {
  FileArchive,
  HardDrive,
  Lock,
  LogIn,
  LogOut,
  Moon,
  Sun,
} from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useEntries } from "@/lib/hooks/use-entries";
import { useUserSession } from "@/components/auth/UserSessionProvider";
import { LocalLockSettings } from "@/components/security/LocalLockSettings";
import { ExportDialog } from "@/components/export/ExportDialog";
import { AppInstallSettings } from "@/components/pwa/AppInstallSettings";

function getInitials(name?: string | null, email?: string | null): string {
  const source = name?.trim() || email?.trim() || "M";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function SettingsView() {
  const { resolvedTheme, setTheme } = useTheme();
  const hydrated = useHydrated();
  const { entries } = useEntries();
  const { user, status, isOnlineAuthenticated, isSigningOut, signOut } =
    useUserSession();

  const availableTags = Array.from(
    new Set(entries.flatMap((e) => e.tags ?? []))
  ).sort();

  const currentTheme = hydrated ? resolvedTheme : "light";
  const displayName = user?.name || user?.email || "Local notebook";
  const initials = getInitials(user?.name, user?.email);

  return (
    <div className="flex flex-col gap-9">
      <header className="flex flex-col gap-1.5">
        <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[34px]">
          Settings
        </h1>
        <p className="text-[15px] leading-relaxed text-text-secondary">
          Manage your account session, local device lock, appearance, and
          privacy defaults.
        </p>
      </header>

      {/* Account & Session section */}
      <section
        aria-labelledby="profile-settings-heading"
        className="flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="profile-settings-heading"
            className="font-serif text-[22px] font-medium text-foreground"
          >
            Account
          </h2>
          <Badge variant={isOnlineAuthenticated ? "accent" : "secondary"}>
            {status === "authenticated"
              ? "Signed in with Google"
              : status === "offline_cached"
                ? "Offline · Cached profile"
                : status === "loading"
                  ? "Checking session…"
                  : "Not signed in"}
          </Badge>
        </div>

        <div className="flex flex-col gap-4 rounded-[10px] border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <Avatar className="size-12 shrink-0">
                {user?.image && (
                  <AvatarImage src={user.image} alt={displayName} />
                )}
                <AvatarFallback className="bg-accent text-base font-medium text-accent-foreground">
                  {initials}
                </AvatarFallback>
              </Avatar>

              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="truncate text-base font-semibold text-foreground">
                  {displayName}
                </p>
                <p className="truncate text-sm text-text-secondary">
                  {status === "authenticated"
                    ? user?.email || "Authenticated Google account"
                    : status === "offline_cached"
                      ? `${user?.email ? `${user.email} · ` : ""}Session will re-verify when online`
                      : "Sign in with Google to link your account. Your local journal works offline either way."}
                </p>
              </div>
            </div>

            {isOnlineAuthenticated ? (
              <Button
                type="button"
                variant="outline"
                disabled={isSigningOut}
                onClick={() => void signOut()}
              >
                <LogOut data-icon="inline-start" />
                <span>{isSigningOut ? "Signing out…" : "Sign out"}</span>
              </Button>
            ) : (
              <Button render={<Link href="/login" />} nativeButton={false}>
                <LogIn data-icon="inline-start" />
                <span>Sign in with Google</span>
              </Button>
            )}
          </div>

          <Separator />

          <p className="text-xs leading-relaxed text-text-muted">
            Signing out ends your server session without deleting entries or
            photos already saved locally in this browser.
          </p>
        </div>
      </section>

      <Separator />

      {/* Local PIN / Passphrase Lock section (T17) */}
      <LocalLockSettings />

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

      {/* Export & Backup section (T39) */}
      <section
        aria-labelledby="export-settings-heading"
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <h2
            id="export-settings-heading"
            className="font-serif text-[22px] font-medium text-foreground"
          >
            Export &amp; backup
          </h2>
          <p className="text-sm text-text-secondary">
            Download a portable ZIP archive of your Markdown journal entries and
            local photographs directly in your browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[10px] border border-border bg-surface p-5">
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            <FileArchive
              className="mt-0.5 size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">
                Client-side ZIP export ({entries.length}{" "}
                {entries.length === 1 ? "entry" : "entries"})
              </p>
              <p className="text-sm leading-relaxed text-text-secondary">
                Works offline using locally stored entries and compressed photo
                Blobs, including a structured manifest.json.
              </p>
            </div>
          </div>

          <ExportDialog
            entries={entries}
            availableTags={availableTags}
            triggerVariant="outline"
            triggerLabel="Export ZIP"
          />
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
              className="mt-0.5 size-4 shrink-0 text-status-synced"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">
                Default entry visibility: Private — Only Me
              </p>
              <p className="text-sm leading-relaxed text-text-secondary">
                Every newly created entry starts private and stays private when
                edited. Entries are never shared unless you explicitly choose to
                assign them to a shared timeline.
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
                account&apos;s isolated browser IndexedDB via Dexie.js so you
                can write, search, organize, export, and unlock offline, with
                automatic cloud sync when signed in.
              </p>
            </div>
          </div>
        </div>
      </section>

      <Separator />

      <AppInstallSettings />
    </div>
  );
}
