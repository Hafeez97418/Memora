"use client";

import * as React from "react";
import { Check, ChevronDown, Lock, Users } from "lucide-react";
import type { EntryVisibility } from "@/lib/types/journal";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface VisibilitySelectorProps {
  visibility: EntryVisibility;
  timelineName?: string | null;
  onChangeVisibility?: (nextVisibility: EntryVisibility) => void;
  disabled?: boolean;
  className?: string;
}

export function VisibilitySelector({
  visibility,
  timelineName,
  onChangeVisibility,
  disabled = false,
  className,
}: VisibilitySelectorProps) {
  const [open, setOpen] = React.useState(false);

  const isPrivate = visibility !== "shared";

  const handleMakePrivate = () => {
    onChangeVisibility?.("private");
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button
            type="button"
            disabled={disabled}
            aria-label={
              isPrivate
                ? "Entry visibility: Private — Only Me. Open visibility settings."
                : `Entry visibility: Shared in ${timelineName ?? "shared timeline"}. Open visibility settings.`
            }
            className={cn(
              "inline-flex min-h-8 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50",
              isPrivate
                ? "border-status-synced/30 bg-status-synced-soft text-status-synced hover:border-status-synced/50"
                : "border-primary/30 bg-accent text-accent-foreground hover:border-primary/50",
              className
            )}
          />
        }
      >
        {isPrivate ? (
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Users className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>
          {isPrivate
            ? "Private — Only Me"
            : `Shared · ${timelineName ?? "Timeline"}`}
        </span>
        <ChevronDown className="size-3 shrink-0 opacity-75" aria-hidden="true" />
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Entry visibility</DialogTitle>
          <DialogDescription>
            Every journal entry in Memora defaults to private. Visibility never
            changes automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          {/* Private option (default selected) */}
          <div
            className={cn(
              "flex items-start justify-between gap-3 rounded-lg border p-4",
              isPrivate
                ? "border-status-synced/45 bg-status-synced-soft/70"
                : "border-border bg-surface"
            )}
          >
            <div className="flex items-start gap-3">
              <Lock
                className="mt-0.5 size-4 shrink-0 text-status-synced"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1">
                <span className="text-sm font-medium text-foreground">
                  Private — Only Me
                </span>
                <span className="text-xs leading-relaxed text-text-secondary">
                  Visible only in your personal notebook. Not shared with any
                  timeline or collaborator.
                </span>
              </div>
            </div>
            {isPrivate && (
              <span
                aria-label="Currently selected"
                className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-status-synced text-primary-foreground"
              >
                <Check className="size-3" aria-hidden="true" />
              </span>
            )}
          </div>

          {/* Shared timeline option (prepared for Phase 9) */}
          <div
            aria-disabled="true"
            className="flex items-start justify-between gap-3 rounded-lg border border-border bg-secondary/45 p-4 opacity-75"
          >
            <div className="flex items-start gap-3">
              <Users
                className="mt-0.5 size-4 shrink-0 text-text-muted"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1">
                <span className="text-sm font-medium text-foreground">
                  Shared timeline (Coming in Phase 9)
                </span>
                <span className="text-xs leading-relaxed text-text-secondary">
                  Moving an entry to a shared timeline will always require
                  selecting a specific timeline and confirming explicitly.
                </span>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          {!isPrivate && onChangeVisibility && (
            <Button type="button" onClick={handleMakePrivate}>
              <Lock data-icon="inline-start" />
              <span>Switch back to Private</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
