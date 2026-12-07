"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Lock,
  LogIn,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  type NavItem,
} from "./nav-items";
import { ThemeToggle } from "./ThemeToggle";

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

function getInitials(name?: string | null, email?: string | null): string {
  const source = name?.trim() || email?.trim() || "M";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function SidebarNavLink({
  item,
  active,
  collapsed,
  badgeCount = 0,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  badgeCount?: number;
}) {
  const Icon = item.icon;

  const linkContent = (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? item.label : undefined}
      className={cn(
        "relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-[14px] transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
        collapsed && "justify-center px-0",
        active
          ? "bg-accent font-medium text-accent-foreground before:absolute before:top-2 before:bottom-2 before:left-0 before:w-[3px] before:rounded-r-sm before:bg-primary"
          : "font-normal text-text-secondary hover:bg-surface-hover hover:text-foreground"
      )}
    >
      <Icon
        className={cn(
          "size-[18px] shrink-0",
          active ? "text-accent-foreground" : "text-text-muted"
        )}
        aria-hidden="true"
      />
      {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
      {!collapsed && badgeCount > 0 && (
        <span
          aria-label={`${badgeCount} pending`}
          className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold leading-none text-primary-foreground"
        >
          {badgeCount}
        </span>
      )}
    </Link>
  );

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger render={linkContent} />
        <TooltipContent side="right">{item.label}</TooltipContent>
      </Tooltip>
    );
  }

  return linkContent;
}

export function Sidebar({ collapsed, onToggleCollapse }: SidebarProps) {
  const pathname = usePathname();
  const { user, status, isOnlineAuthenticated, isSigningOut, signOut } =
    useUserSession();
  const { summary: lockSummary, lockNow } = useAppLock();
  const timelinesCtx = useOptionalTimelines();
  const pendingInviteCount = timelinesCtx?.pendingInvitations.length ?? 0;

  const displayName = user?.name || user?.email || "Local notebook";
  const subtitle =
    status === "authenticated"
      ? user?.email || "Signed in with Google"
      : status === "offline_cached"
        ? "Offline · Local notebook"
        : "Not signed in";
  const initials = getInitials(user?.name, user?.email);

  return (
    <aside
      aria-label="Workspace sidebar"
      className={cn(
        "hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-20 lg:flex lg:flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 ease-out",
        collapsed ? "lg:w-[76px]" : "lg:w-[260px]"
      )}
    >
      {/* Top brand bar */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center px-3",
          collapsed ? "justify-center" : "justify-between px-4"
        )}
      >
        <MemoraBrand compact={collapsed} />
        {!collapsed && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={onToggleCollapse}
                  aria-label="Collapse sidebar"
                  aria-expanded={!collapsed}
                  className="text-text-muted hover:text-foreground"
                />
              }
            >
              <PanelLeftClose />
            </TooltipTrigger>
            <TooltipContent side="right">Collapse sidebar</TooltipContent>
          </Tooltip>
        )}
      </div>

      {/* Expand button when collapsed */}
      {collapsed && (
        <div className="flex justify-center px-3 pb-2">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={onToggleCollapse}
                  aria-label="Expand sidebar"
                  aria-expanded={!collapsed}
                  className="text-text-muted hover:text-foreground"
                />
              }
            >
              <PanelLeftOpen />
            </TooltipTrigger>
            <TooltipContent side="right">Expand sidebar</TooltipContent>
          </Tooltip>
        </div>
      )}

      {/* Primary action: New entry & timeline switcher */}
      <div className={cn("flex flex-col gap-2.5 px-3 pb-4 pt-1", !collapsed && "px-4")}>
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  render={<Link href="/journal/new" />}
                  nativeButton={false}
                  size="icon"
                  aria-label="New entry"
                  className="w-full"
                />
              }
            >
              <PenLine />
            </TooltipTrigger>
            <TooltipContent side="right">New entry</TooltipContent>
          </Tooltip>
        ) : (
          <>
            <Button
              render={<Link href="/journal/new" />}
              nativeButton={false}
              className="w-full justify-start"
            >
              <PenLine data-icon="inline-start" />
              New entry
            </Button>
            <TimelineSelector />
          </>
        )}
      </div>

      {/* Primary navigation */}
      <nav
        aria-label="Primary navigation"
        className={cn(
          "flex flex-1 flex-col gap-1 overflow-y-auto px-3",
          !collapsed && "px-4"
        )}
      >
        <ul className="flex flex-col gap-1">
          {PRIMARY_NAV_ITEMS.map((item) => (
            <li key={item.href}>
              <SidebarNavLink
                item={item}
                active={isNavItemActive(pathname, item.href)}
                collapsed={collapsed}
                badgeCount={item.href === "/shared" ? pendingInviteCount : 0}
              />
            </li>
          ))}
        </ul>

        <div className="py-3">
          <Separator />
        </div>

        <ul className="flex flex-col gap-1">
          {SECONDARY_NAV_ITEMS.map((item) => (
            <li key={item.href}>
              <SidebarNavLink
                item={item}
                active={isNavItemActive(pathname, item.href)}
                collapsed={collapsed}
              />
            </li>
          ))}
        </ul>
      </nav>

      {/* Bottom local readiness, install button, lock button & user profile */}
      <div className="mt-auto shrink-0">
        {!collapsed && (
          <div className="px-4 pb-2 empty:hidden">
            <InstallMemoraButton
              variant="outline"
              size="sm"
              className="w-full justify-start"
            />
          </div>
        )}

        {!collapsed && (
          <SidebarSyncStrip
            showLockButton={lockSummary.enabled}
            onLock={lockNow}
          />
        )}

        {collapsed && lockSummary.enabled && (
          <div className="mb-2 flex justify-center px-3">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={lockNow}
                    aria-label="Lock notebook now"
                  />
                }
              >
                <Lock />
              </TooltipTrigger>
              <TooltipContent side="right">Lock notebook</TooltipContent>
            </Tooltip>
          </div>
        )}

        <Separator />

        <div
          className={cn(
            "flex items-center gap-1.5 p-3",
            collapsed ? "flex-col justify-center" : "justify-between px-4"
          )}
        >
          <Link
            href={user ? "/settings" : "/login"}
            aria-label={
              collapsed
                ? user
                  ? `${displayName} — Open account settings`
                  : "Sign in with Google"
                : undefined
            }
            className={cn(
              "flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              collapsed && "flex-none justify-center p-1"
            )}
          >
            <Avatar className="size-8 shrink-0">
              {user?.image && (
                <AvatarImage src={user.image} alt={displayName} />
              )}
              <AvatarFallback className="bg-accent text-xs font-medium text-accent-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            {!collapsed && (
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium leading-tight text-foreground">
                  {displayName}
                </span>
                <span className="truncate text-xs leading-tight text-text-muted">
                  {subtitle}
                </span>
              </div>
            )}
          </Link>

          <div className={cn("flex items-center", collapsed && "flex-col")}>
            {isOnlineAuthenticated ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={isSigningOut}
                      onClick={() => void signOut()}
                      aria-label="Sign out"
                      className="text-text-muted hover:text-foreground"
                    />
                  }
                >
                  <LogOut />
                </TooltipTrigger>
                <TooltipContent side="right">Sign out</TooltipContent>
              </Tooltip>
            ) : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      render={<Link href="/login" />}
                      nativeButton={false}
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Sign in with Google"
                      className="text-text-muted hover:text-foreground"
                    />
                  }
                >
                  <LogIn />
                </TooltipTrigger>
                <TooltipContent side="right">
                  Sign in with Google
                </TooltipContent>
              </Tooltip>
            )}

            <ThemeToggle compact />
          </div>
        </div>
      </div>
    </aside>
  );
}
