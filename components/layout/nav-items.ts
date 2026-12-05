import type { LucideIcon } from "lucide-react";
import {
  BookText,
  Calendar,
  Home,
  Search,
  Settings,
  Users,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  {
    label: "Home",
    href: "/dashboard",
    icon: Home,
    description: "Daily overview and recent entries",
  },
  {
    label: "My Journal",
    href: "/journal",
    icon: BookText,
    description: "Chronological personal entries",
  },
  {
    label: "Calendar",
    href: "/calendar",
    icon: Calendar,
    description: "Browse entries by date",
  },
  {
    label: "Shared Timelines",
    href: "/shared",
    icon: Users,
    description: "Collaborative timelines and roles",
  },
  {
    label: "Search",
    href: "/search",
    icon: Search,
    description: "Find entries, notes, and tags",
  },
];

export const SECONDARY_NAV_ITEMS: NavItem[] = [
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    description: "Appearance, privacy, and preferences",
  },
];

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") {
    return pathname === "/" || pathname === "/dashboard";
  }
  if (href === "/journal") {
    return (
      pathname === "/journal" ||
      (pathname.startsWith("/journal/") && pathname !== "/journal/new")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
