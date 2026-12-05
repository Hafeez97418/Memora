"use client";

import Link from "next/link";
import { format } from "date-fns";
import { PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/hooks/use-hydrated";

function getGreetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

interface DashboardHeaderProps {
  userName?: string;
}

export function DashboardHeader({ userName = "Elena" }: DashboardHeaderProps) {
  const hydrated = useHydrated();
  const now = hydrated ? new Date() : null;

  const greeting = now
    ? `${getGreetingForHour(now.getHours())}, ${userName}`
    : `Welcome back, ${userName}`;
  const formattedDate = now ? format(now, "EEEE, MMMM d, yyyy") : "\u00A0";

  return (
    <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1.5">
        <p
          suppressHydrationWarning
          className="min-h-5 text-[13px] font-medium text-text-secondary"
        >
          {formattedDate}
        </p>
        <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[36px]">
          {greeting}
        </h1>
        <p className="mt-0.5 max-w-xl text-[15px] leading-relaxed text-text-secondary">
          A quiet place for daily notes and long-form reflection. Every new
          entry starts private on this device.
        </p>
      </div>

      <div className="shrink-0">
        <Button
          render={<Link href="/journal/new" />}
          nativeButton={false}
          size="lg"
          className="w-full sm:w-auto"
        >
          <PenLine data-icon="inline-start" />
          New entry
        </Button>
      </div>
    </header>
  );
}
