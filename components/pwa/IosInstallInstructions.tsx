"use client";

import { PlusSquare, Share } from "lucide-react";
import { cn } from "@/lib/utils";

/** Step-by-step Add to Home Screen guidance for iOS / iPadOS Safari (no fake native button). */
export function IosInstallInstructions({ className }: { className?: string }) {
  return (
    <ol
      aria-label="Install Memora on iPhone or iPad"
      className={cn(
        "flex flex-col gap-2 text-sm leading-relaxed text-text-secondary",
        className
      )}
    >
      <li className="flex items-start gap-2">
        <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground">
          1
        </span>
        <span>
          Tap the{" "}
          <Share
            className="inline size-3.5 -translate-y-px text-foreground"
            aria-label="Share"
          />{" "}
          <strong className="font-medium text-foreground">Share</strong> button
          in Safari&apos;s toolbar.
        </span>
      </li>
      <li className="flex items-start gap-2">
        <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground">
          2
        </span>
        <span>
          Choose{" "}
          <PlusSquare
            className="inline size-3.5 -translate-y-px text-foreground"
            aria-hidden="true"
          />{" "}
          <strong className="font-medium text-foreground">
            Add to Home Screen
          </strong>
          .
        </span>
      </li>
      <li className="flex items-start gap-2">
        <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground">
          3
        </span>
        <span>
          Tap <strong className="font-medium text-foreground">Add</strong>, then
          open Memora from your Home Screen.
        </span>
      </li>
    </ol>
  );
}
