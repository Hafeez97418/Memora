"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Lock,
  LogIn,
  LogOut,
  Menu,
  PenLine,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useUserSession } from "@/components/auth/UserSessionProvider";
import { useAppLock } from "@/components/security/AppLockProvider";
import { SidebarSyncStrip } from "@/components/sync/SidebarSyncStrip";
import { InstallMemoraButton } from "@/components/pwa/InstallMemoraButton";
import { TimelineSelector } from "@/components/timelines/TimelineSelector";
import { useOptionalTimelines } from "@/components/timelines/TimelineProvider";
import { MemoraBrand } from "./MemoraBrand";
import {
  PRIMARY_NAV_ITEMS,
  SECONDARY_NAV_ITEMS,
  isNavItemActive,
} from "./nav-items";
import { ThemeToggle } from "./ThemeToggle";

function getInitials(name?: string | null, email?: string | null): string {
  const source = name?.trim() || email?.trim() || "M";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function MobileNavigation() {
  const pathname = usePathname();
  const { user, status, isOnlineAuthenticated, isSigningOut, signOut } =
    useUserSession();
  const { summary: lockSummary, lockNow } = useAppLock();
  const timelinesCtx = useOptionalTimelines();
  const pendingInviteCount = timelinesCtx?.pendingInvitations.length ?? 0;

  const [openedAtPathname, setOpenedAtPathname] = React.useState<string | null>(
    null
  );
  const open = openedAtPathname === pathname;

  const setOpen = (nextOpen: boolean) => {
    setOpenedAtPathname(nextOpen ? pathname : null);
  };

  const displayName = user?.name || user?.email || "Local notebook";
  const subtitle =
    status === "authenticated"
      ? user?.email || "Signed in with Google"
      : status === "offline_cached"
        ? "Offline · Local notebook"
        : "Sign in with Google";
  const initials = getInitials(user?.name, user?.email);

  return (
    <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-2 border-b border-border bg-surface/95 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-xs sm:px-5 lg:hidden">
      <div className="flex min-w-0 items-center gap-1.5">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Open navigation menu"
                aria-expanded={open}
              />
            }
          >
            <Menu />
          </SheetTrigger>

          <SheetContent
            side="left"
            className="flex w-[290px] max-w-[85vw] flex-col border-r border-border bg-sidebar p-0"
          >
            <SheetHeader className="flex-row items-center justify-between border-b border-border px-4 py-3 text-left">
              <MemoraBrand onNavigate={() => setOpen(false)} />
              <SheetTitle className="sr-only">Memora navigation</SheetTitle>
              <SheetDescription className="sr-only">
                Navigate between dashboard, journal, calendar, shared timelines,
                search, and settings.
              </SheetDescription>
            </SheetHeader>

            <div className="flex flex-col gap-2.5 px-4 pt-4 pb-3">
              <Button
                render={
                  <Link href="/journal/new" onClick={() => setOpen(false)} />
                }
                nativeButton={false}
                className="w-full justify-start"
              >
                <PenLine data-icon="inline-start" />
                New entry
              </Button>
              <TimelineSelector onAfterSelect={() => setOpen(false)} />
            </div>

            <nav
              aria-label="Mobile navigation"
              className="flex flex-1 flex-col gap-1 overflow-y-auto px-4 pb-4"
            >
              <ul className="flex flex-col gap-1">
                {PRIMARY_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(pathname, item.href);

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-[15px] transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                          active
                            ? "bg-accent font-medium text-accent-foreground before:absolute before:top-2 before:bottom-2 before:left-0 before:w-[3px] before:rounded-r-sm before:bg-primary"
                            : "text-text-secondary hover:bg-surface-hover hover:text-foreground"
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-[18px] shrink-0",
                            active
                              ? "text-accent-foreground"
                              : "text-text-muted"
                          )}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {item.label}
                        </span>
                        {item.href === "/shared" && pendingInviteCount > 0 && (
                          <span
                            aria-label={`${pendingInviteCount} pending`}
                            className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold leading-none text-primary-foreground"
                          >
                            {pendingInviteCount}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>

              <div className="py-3">
                <Separator />
              </div>

              <ul className="flex flex-col gap-1">
                {SECONDARY_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(pathname, item.href);

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-[15px] transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                          active
                            ? "bg-accent font-medium text-accent-foreground before:absolute before:top-2 before:bottom-2 before:left-0 before:w-[3px] before:rounded-r-sm before:bg-primary"
                            : "text-text-secondary hover:bg-surface-hover hover:text-foreground"
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-[18px] shrink-0",
                            active
                              ? "text-accent-foreground"
                              : "text-text-muted"
                          )}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {item.label}
                        </span>
                        {item.href === "/shared" && pendingInviteCount > 0 && (
                          <span
                            aria-label={`${pendingInviteCount} pending`}
                            className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold leading-none text-primary-foreground"
                          >
                            {pendingInviteCount}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="mt-auto shrink-0 pb-[env(safe-area-inset-bottom)]">
              <div className="px-4 pb-2 empty:hidden">
                <InstallMemoraButton
                  variant="outline"
                  size="sm"
                  className="w-full justify-start"
                  onOutcome={() => setOpen(false)}
                />
              </div>

              <SidebarSyncStrip
                mobile
                showLockButton={lockSummary.enabled}
                onLock={lockNow}
                onAfterAction={() => setOpen(false)}
              />

              <Separator />

              <div className="flex items-center justify-between gap-1.5 px-4 py-3">
                <Link
                  href={user ? "/settings" : "/login"}
                  onClick={() => setOpen(false)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
                >
                  <Avatar className="size-8 shrink-0">
                    {user?.image && (
                      <AvatarImage src={user.image} alt={displayName} />
                    )}
                    <AvatarFallback className="bg-accent text-xs font-medium text-accent-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium leading-tight text-foreground">
                      {displayName}
                    </span>
                    <span className="truncate text-xs leading-tight text-text-muted">
                      {subtitle}
                    </span>
                  </div>
                </Link>

                {isOnlineAuthenticated ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={isSigningOut}
                    onClick={() => {
                      setOpen(false);
                      void signOut();
                    }}
                    aria-label="Sign out"
                  >
                    <LogOut />
                  </Button>
                ) : (
                  <Button
                    render={<Link href="/login" onClick={() => setOpen(false)} />}
                    nativeButton={false}
                    variant="ghost"
                    size="icon"
                    aria-label="Sign in with Google"
                  >
                    <LogIn />
                  </Button>
                )}

                <ThemeToggle compact />
              </div>
            </div>
          </SheetContent>
        </Sheet>

        <MemoraBrand />
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {lockSummary.enabled && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={lockNow}
            aria-label="Lock notebook now"
          >
            <Lock />
          </Button>
        )}

        <Button
          render={<Link href="/search" />}
          nativeButton={false}
          variant="ghost"
          size="icon"
          aria-label="Search entries"
        >
          <Search />
        </Button>

        <Button
          render={<Link href="/journal/new" />}
          nativeButton={false}
          aria-label="New entry"
          className="px-3 sm:px-4"
        >
          <PenLine data-icon="inline-start" />
          <span className="hidden sm:inline">New entry</span>
        </Button>
      </div>
    </header>
  );
}
