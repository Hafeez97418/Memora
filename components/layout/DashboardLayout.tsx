"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { MobileNavigation } from "./MobileNavigation";
import { Sidebar } from "./Sidebar";

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);

  return (
    <div className="flex min-h-screen w-full flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-primary-foreground focus:outline-none focus:ring-3 focus:ring-ring"
      >
        Skip to content
      </a>

      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />

      <MobileNavigation />

      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col transition-[padding-left] duration-200 ease-out",
          sidebarCollapsed ? "lg:pl-[76px]" : "lg:pl-[260px]"
        )}
      >
        <main
          id="main-content"
          className="mx-auto flex w-full max-w-[820px] min-w-0 flex-1 flex-col px-4 pt-7 pb-[calc(1.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-10 sm:pb-[calc(2.5rem+env(safe-area-inset-bottom))] lg:px-10 lg:py-12"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
