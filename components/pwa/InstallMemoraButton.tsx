"use client";

import * as React from "react";
import { Download, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  promptInstall,
  usePwaState,
  type InstallOutcome,
} from "@/lib/pwa/pwa-store";

interface InstallMemoraButtonProps {
  className?: string;
  size?: React.ComponentProps<typeof Button>["size"];
  variant?: React.ComponentProps<typeof Button>["variant"];
  label?: string;
  onOutcome?: (outcome: InstallOutcome) => void;
}

/**
 * Renders only when the browser has offered a native install prompt
 * (Chromium `beforeinstallprompt`). Never shown on iOS or after installation.
 */
export function InstallMemoraButton({
  className,
  size = "default",
  variant = "default",
  label = "Install Memora",
  onOutcome,
}: InstallMemoraButtonProps) {
  const pwa = usePwaState();

  if (
    !pwa.hydrated ||
    !pwa.canPromptInstall ||
    pwa.isStandalone ||
    pwa.installedThisSession
  ) {
    return null;
  }

  const handleClick = async () => {
    const outcome = await promptInstall();
    onOutcome?.(outcome);
  };

  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      disabled={pwa.isPrompting}
      onClick={() => void handleClick()}
      className={cn(className)}
    >
      {pwa.isPrompting ? (
        <Loader2 className="motion-safe:animate-spin" data-icon="inline-start" />
      ) : (
        <Download data-icon="inline-start" />
      )}
      <span>{pwa.isPrompting ? "Opening installer…" : label}</span>
    </Button>
  );
}
