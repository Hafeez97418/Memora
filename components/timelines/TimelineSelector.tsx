"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  ChevronsUpDown,
  Lock,
  Plus,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  PERSONAL_TIMELINE_SELECTION,
  useOptionalTimelines,
} from "./TimelineProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

function formatRoleLabel(role: string): string {
  if (role === "owner") return "Owner";
  if (role === "contributor") return "Contributor";
  return "Viewer";
}

interface TimelineSelectorProps {
  onAfterSelect?: () => void;
}

export function TimelineSelector({ onAfterSelect }: TimelineSelectorProps) {
  const router = useRouter();
  const ctx = useOptionalTimelines();
  const [open, setOpen] = React.useState(false);

  if (!ctx) return null;

  const {
    sharedTimelines,
    selectedTimeline,
    isPersonalSelected,
    selectTimeline,
  } = ctx;

  const activeTitle = isPersonalSelected
    ? "My Journal"
    : (selectedTimeline?.title ?? "Shared timeline");
  const activeRole = isPersonalSelected
    ? "Private"
    : selectedTimeline?.access_revoked
      ? "Revoked"
      : formatRoleLabel(selectedTimeline?.role ?? "viewer");

  const handleChoose = (id: string) => {
    selectTimeline(id);
    setOpen(false);
    onAfterSelect?.();
    router.push("/journal");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label={`Active timeline: ${activeTitle} (${activeRole}). Switch timeline.`}
            className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-left transition-colors hover:border-border-strong hover:bg-surface-hover/50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          />
        }
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {isPersonalSelected ? (
            <Lock
              className="size-4 shrink-0 text-status-synced"
              aria-hidden="true"
            />
          ) : (
            <Users
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
          )}
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-xs font-semibold leading-tight text-foreground">
              {activeTitle}
            </span>
            <span className="truncate text-[11px] leading-tight text-text-muted">
              {activeRole}
            </span>
          </span>
        </span>
        <ChevronsUpDown
          className="size-3.5 shrink-0 text-text-muted"
          aria-hidden="true"
        />
      </DialogTrigger>

      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-medium">
            Switch timeline
          </DialogTitle>
          <DialogDescription>
            Choose between your private personal journal and shared timelines
            you own or have joined.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          {/* Personal timeline */}
          <button
            type="button"
            onClick={() => handleChoose(PERSONAL_TIMELINE_SELECTION)}
            className={cn(
              "flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors",
              isPersonalSelected
                ? "border-primary/40 bg-accent/60"
                : "border-border bg-surface hover:bg-surface-hover/50"
            )}
          >
            <div className="flex min-w-0 items-center gap-3">
              <Lock
                className="size-4 shrink-0 text-status-synced"
                aria-hidden="true"
              />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium text-foreground">
                  My Journal
                </span>
                <span className="text-xs text-text-secondary">
                  Personal · Private — Only Me
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Badge variant="secondary">Owner</Badge>
              {isPersonalSelected && (
                <Check className="size-4 text-primary" aria-hidden="true" />
              )}
            </div>
          </button>

          {sharedTimelines.length > 0 && (
            <>
              <div className="pt-2 text-xs font-medium text-text-muted">
                Shared timelines
              </div>
              {sharedTimelines.map((tl) => {
                const selected =
                  !isPersonalSelected && selectedTimeline?.id === tl.id;
                return (
                  <button
                    key={tl.id}
                    type="button"
                    onClick={() => handleChoose(tl.id)}
                    className={cn(
                      "flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors",
                      selected
                        ? "border-primary/40 bg-accent/60"
                        : "border-border bg-surface hover:bg-surface-hover/50"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {tl.access_revoked ? (
                        <AlertTriangle
                          className="size-4 shrink-0 text-status-failed"
                          aria-hidden="true"
                        />
                      ) : (
                        <Users
                          className="size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      )}
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium text-foreground">
                          {tl.title}
                        </span>
                        <span className="truncate text-xs text-text-secondary">
                          {tl.access_revoked
                            ? "Access revoked · Local copy only"
                            : tl.description || "Shared timeline"}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge
                        variant={tl.access_revoked ? "destructive" : "accent"}
                      >
                        {tl.access_revoked
                          ? "Revoked"
                          : formatRoleLabel(tl.role)}
                      </Badge>
                      {selected && (
                        <Check
                          className="size-4 text-primary"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </>
          )}
        </div>

        <Separator />

        <DialogFooter className="sm:justify-between">
          <Button
            render={<Link href="/shared" />}
            nativeButton={false}
            variant="outline"
            onClick={() => {
              setOpen(false);
              onAfterSelect?.();
            }}
          >
            <Plus data-icon="inline-start" />
            <span>Create or manage shared</span>
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
