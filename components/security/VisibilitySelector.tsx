"use client";

import * as React from "react";
import Link from "next/link";
import { Check, ChevronDown, Lock, Users } from "lucide-react";
import type { EntryVisibility, LocalTimelineRecord } from "@/lib/types/journal";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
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

export interface VisibilityDestination {
  visibility: EntryVisibility;
  timelineId: string | null;
  timelineName: string | null;
}

interface VisibilitySelectorProps {
  visibility: EntryVisibility;
  timelineId?: string | null;
  timelineName?: string | null;
  writableTimelines?: LocalTimelineRecord[];
  onChangeDestination?: (destination: VisibilityDestination) => void;
  onChangeVisibility?: (nextVisibility: EntryVisibility) => void;
  disabled?: boolean;
  className?: string;
}

export function VisibilitySelector({
  visibility,
  timelineId = null,
  timelineName,
  writableTimelines = [],
  onChangeDestination,
  onChangeVisibility,
  disabled = false,
  className,
}: VisibilitySelectorProps) {
  const [open, setOpen] = React.useState(false);

  const isPrivate = visibility !== "shared";

  const handleSelectPrivate = () => {
    if (onChangeDestination) {
      onChangeDestination({
        visibility: "private",
        timelineId: null,
        timelineName: null,
      });
    } else {
      onChangeVisibility?.("private");
    }
    setOpen(false);
  };

  const handleSelectSharedTimeline = (tl: LocalTimelineRecord) => {
    if (onChangeDestination) {
      onChangeDestination({
        visibility: "shared",
        timelineId: tl.id,
        timelineName: tl.title,
      });
    } else {
      onChangeVisibility?.("shared");
    }
    setOpen(false);
  };

  const activeSharedTimelines = writableTimelines.filter(
    (tl) =>
      !tl.is_personal &&
      !tl.access_revoked &&
      (tl.role === "owner" || tl.role === "contributor")
  );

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
              "inline-flex min-h-8 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-60",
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
        <span className="max-w-[180px] truncate">
          {isPrivate
            ? "Private — Only Me"
            : `Shared · ${timelineName ?? "Timeline"}`}
        </span>
        {!disabled && (
          <ChevronDown
            className="size-3 shrink-0 opacity-75"
            aria-hidden="true"
          />
        )}
      </DialogTrigger>

      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Entry visibility</DialogTitle>
          <DialogDescription>
            Personal entries default to Private — Only Me. Choose a specific
            shared timeline only when you want collaborators to see this entry.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2.5">
          {/* Private option (default) */}
          <button
            type="button"
            onClick={handleSelectPrivate}
            className={cn(
              "flex w-full items-start justify-between gap-3 rounded-lg border p-3.5 text-left transition-colors",
              isPrivate
                ? "border-status-synced/45 bg-status-synced-soft/70"
                : "border-border bg-surface hover:bg-surface-hover/50"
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
                  Visible only in your personal journal. Not shared with any
                  collaborator.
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
          </button>

          {/* Writable shared timelines */}
          {activeSharedTimelines.length > 0 ? (
            <div className="flex flex-col gap-2 pt-1">
              <span className="text-xs font-medium text-text-muted">
                Shared timelines you can write to
              </span>
              {activeSharedTimelines.map((tl) => {
                const isSelected = !isPrivate && timelineId === tl.id;
                return (
                  <button
                    key={tl.id}
                    type="button"
                    onClick={() => handleSelectSharedTimeline(tl)}
                    className={cn(
                      "flex w-full items-start justify-between gap-3 rounded-lg border p-3.5 text-left transition-colors",
                      isSelected
                        ? "border-primary/45 bg-accent/70"
                        : "border-border bg-surface hover:bg-surface-hover/50"
                    )}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <Users
                        className="mt-0.5 size-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-foreground">
                            {tl.title}
                          </span>
                          <Badge variant="secondary" className="text-[10px]">
                            {tl.role === "owner" ? "Owner" : "Contributor"}
                          </Badge>
                        </div>
                        <span className="text-xs leading-relaxed text-text-secondary">
                          {tl.description ||
                            "Visible to invited members of this shared timeline."}
                        </span>
                      </div>
                    </div>
                    {isSelected && (
                      <span
                        aria-label="Currently selected"
                        className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
                      >
                        <Check className="size-3" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-secondary/45 p-3.5">
              <div className="flex items-start gap-3">
                <Users
                  className="mt-0.5 size-4 shrink-0 text-text-muted"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-foreground">
                    No writable shared timelines yet
                  </span>
                  <span className="text-xs leading-relaxed text-text-secondary">
                    Create a shared timeline or accept a Contributor invitation
                    on the Shared Timelines page.
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="sm:justify-between">
          <Button
            render={<Link href="/shared" />}
            nativeButton={false}
            variant="ghost"
            size="sm"
            onClick={() => setOpen(false)}
          >
            Manage shared timelines
          </Button>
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
