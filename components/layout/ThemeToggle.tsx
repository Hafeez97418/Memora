"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useHydrated } from "@/lib/hooks/use-hydrated";

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export function ThemeToggle({ compact = true, className }: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const hydrated = useHydrated();

  const isDark = hydrated && resolvedTheme === "dark";
  const label = isDark ? "Switch to light paper theme" : "Switch to dark theme";

  const toggle = () => {
    setTheme(isDark ? "light" : "dark");
  };

  if (!compact) {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={toggle}
        aria-label={label}
        className={className}
      >
        {isDark ? (
          <Sun data-icon="inline-start" />
        ) : (
          <Moon data-icon="inline-start" />
        )}
        {isDark ? "Light paper" : "Dark mode"}
      </Button>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggle}
            aria-label={label}
            className={className}
          />
        }
      >
        {isDark ? <Sun /> : <Moon />}
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
