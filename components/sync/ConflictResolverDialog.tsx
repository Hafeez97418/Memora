"use client";

import * as React from "react";
import { AlertTriangle, Cloud, GitMerge, HardDrive, Loader2 } from "lucide-react";
import { useSync } from "@/components/sync/SyncProvider";
import type { SyncConflictRecord } from "@/lib/sync/sync-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function buildInitialMergedBody(conflict: SyncConflictRecord): string {
  const localBody = conflict.local_snapshot.body_markdown.trim();
  const cloudBody = conflict.cloud_snapshot.body_markdown.trim();
  if (!localBody) return cloudBody;
  if (!cloudBody || localBody === cloudBody) return localBody;
  return `${localBody}\n\n---\n\n${cloudBody}`;
}

function ConflictResolverInner({
  conflict,
  onClose,
  onResolve,
}: {
  conflict: SyncConflictRecord;
  onClose: () => void;
  onResolve: (
    conflictId: string,
    choice: "keep_local" | "keep_cloud" | "merge",
    merged?: { title: string; bodyMarkdown: string }
  ) => Promise<void>;
}) {
  const [mergeMode, setMergeMode] = React.useState(false);
  const [mergedTitle, setMergedTitle] = React.useState(
    conflict.local_snapshot.title || conflict.cloud_snapshot.title
  );
  const [mergedBody, setMergedBody] = React.useState(() =>
    buildInitialMergedBody(conflict)
  );
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleChoice = async (
    choice: "keep_local" | "keep_cloud" | "merge"
  ) => {
    setIsSubmitting(true);
    setError(null);
    try {
      if (choice === "merge") {
        await onResolve(conflict.id, "merge", {
          title: mergedTitle,
          bodyMarkdown: mergedBody,
        });
      } else {
        await onResolve(conflict.id, choice);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not resolve this conflict right now."
      );
      setIsSubmitting(false);
    }
  };

  const localDeleted = conflict.local_snapshot.deleted_at !== null;
  const cloudDeleted = conflict.cloud_snapshot.deleted_at !== null;

  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <div className="flex items-center gap-2 text-status-pending">
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          <span className="text-xs font-medium uppercase tracking-wider">
            Sync conflict
          </span>
        </div>
        <DialogTitle className="font-serif text-xl font-medium">
          Choose which version to keep
        </DialogTitle>
        <DialogDescription>
          This journal entry changed on another device while you had unsynced
          local edits. Nothing has been lost — compare both copies below.
        </DialogDescription>
      </DialogHeader>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-status-failed-soft px-3.5 py-2.5 text-sm text-status-failed"
        >
          {error}
        </div>
      )}

      {/* Side-by-side / stacked comparison */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Local version */}
        <div className="flex flex-col gap-2.5 rounded-[10px] border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
              <HardDrive
                className="size-3.5 text-status-info"
                aria-hidden="true"
              />
              This device (local)
            </span>
            <span className="text-xs text-text-muted">
              {formatTimestamp(conflict.local_snapshot.updated_at)}
            </span>
          </div>

          <Separator />

          {localDeleted ? (
            <p className="rounded-md bg-secondary/70 px-3 py-2 text-sm text-text-secondary">
              You deleted this entry locally on this device.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <p className="font-serif text-base font-medium text-foreground">
                {conflict.local_snapshot.title || "Untitled entry"}
              </p>
              <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md bg-secondary/40 p-2.5 text-xs leading-relaxed text-text-secondary">
                {conflict.local_snapshot.body_markdown || "(Empty body)"}
              </div>
            </div>
          )}
        </div>

        {/* Cloud version */}
        <div className="flex flex-col gap-2.5 rounded-[10px] border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
              <Cloud
                className="size-3.5 text-status-synced"
                aria-hidden="true"
              />
              Cloud copy (v{conflict.cloud_snapshot.version})
            </span>
            <span className="text-xs text-text-muted">
              {formatTimestamp(conflict.cloud_snapshot.updated_at)}
            </span>
          </div>

          <Separator />

          {cloudDeleted ? (
            <p className="rounded-md bg-secondary/70 px-3 py-2 text-sm text-text-secondary">
              This entry was deleted on another device.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <p className="font-serif text-base font-medium text-foreground">
                {conflict.cloud_snapshot.title || "Untitled entry"}
              </p>
              <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md bg-secondary/40 p-2.5 text-xs leading-relaxed text-text-secondary">
                {conflict.cloud_snapshot.body_markdown || "(Empty body)"}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Optional manual merge editor */}
      {mergeMode && (
        <div className="flex flex-col gap-3 rounded-[10px] border border-border bg-secondary/35 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
              <GitMerge className="size-3.5 text-primary" aria-hidden="true" />
              Combined entry draft
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMergeMode(false)}
              disabled={isSubmitting}
            >
              Cancel merge
            </Button>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="conflict-merge-title"
              className="text-xs font-medium text-text-secondary"
            >
              Title
            </label>
            <Input
              id="conflict-merge-title"
              value={mergedTitle}
              onChange={(e) => setMergedTitle(e.target.value)}
              placeholder="Entry title"
              disabled={isSubmitting}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="conflict-merge-body"
              className="text-xs font-medium text-text-secondary"
            >
              Entry text (Markdown)
            </label>
            <textarea
              id="conflict-merge-body"
              value={mergedBody}
              onChange={(e) => setMergedBody(e.target.value)}
              rows={7}
              disabled={isSubmitting}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 font-sans text-sm leading-relaxed text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
        </div>
      )}

      <DialogFooter className="flex-wrap gap-2 sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          disabled={isSubmitting}
        >
          Decide later
        </Button>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {!mergeMode ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => setMergeMode(true)}
              >
                <GitMerge data-icon="inline-start" />
                Merge manually
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => void handleChoice("keep_cloud")}
              >
                {cloudDeleted ? "Accept cloud deletion" : "Keep cloud"}
              </Button>
              <Button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleChoice("keep_local")}
              >
                {isSubmitting && (
                  <Loader2
                    className="motion-safe:animate-spin"
                    data-icon="inline-start"
                  />
                )}
                {localDeleted ? "Keep local deletion" : "Keep local"}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleChoice("merge")}
            >
              {isSubmitting && (
                <Loader2
                  className="motion-safe:animate-spin"
                  data-icon="inline-start"
                />
              )}
              Save merged entry
            </Button>
          )}
        </div>
      </DialogFooter>
    </DialogContent>
  );
}

export function ConflictResolverDialog() {
  const { activeConflict, closeConflictDialog, resolveActiveConflict } =
    useSync();

  return (
    <Dialog
      open={Boolean(activeConflict)}
      onOpenChange={(open) => {
        if (!open) closeConflictDialog();
      }}
    >
      {activeConflict && (
        <ConflictResolverInner
          key={activeConflict.id}
          conflict={activeConflict}
          onClose={closeConflictDialog}
          onResolve={resolveActiveConflict}
        />
      )}
    </Dialog>
  );
}
