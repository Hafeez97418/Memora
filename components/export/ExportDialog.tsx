"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileArchive,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { JournalEntry } from "@/lib/types/journal";
import type {
  ExportManifest,
  ExportProgressState,
  ExportScope,
} from "@/lib/export/export-types";
import {
  exportJournalToZip,
  triggerBrowserDownload,
} from "@/lib/export/zip-export";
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

interface ExportDialogProps {
  entries: JournalEntry[];
  filteredEntryIds?: string[];
  availableTags?: string[];
  triggerVariant?: "outline" | "secondary" | "default";
  triggerLabel?: string;
}

export function ExportDialog({
  entries,
  filteredEntryIds,
  availableTags = [],
  triggerVariant = "outline",
  triggerLabel = "Export ZIP",
}: ExportDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [scope, setScope] = React.useState<ExportScope>("all");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [selectedTags, setSelectedTags] = React.useState<string[]>([]);
  const [includeAttachments, setIncludeAttachments] = React.useState(true);
  const [isExporting, setIsExporting] = React.useState(false);
  const [progress, setProgress] = React.useState<ExportProgressState | null>(
    null
  );
  const [lastManifest, setLastManifest] = React.useState<ExportManifest | null>(
    null
  );
  const [error, setError] = React.useState<string | null>(null);

  const hasFilteredSubset =
    Boolean(filteredEntryIds) &&
    filteredEntryIds!.length > 0 &&
    filteredEntryIds!.length < entries.length;

  const estimatedCount = React.useMemo(() => {
    if (scope === "all") return entries.length;
    if (scope === "filtered" && filteredEntryIds) {
      return filteredEntryIds.length;
    }
    if (scope === "date_range") {
      return entries.filter((e) => {
        if (dateFrom && e.entryDate < dateFrom) return false;
        if (dateTo && e.entryDate > dateTo) return false;
        return true;
      }).length;
    }
    if (scope === "tags") {
      if (selectedTags.length === 0) return entries.length;
      return entries.filter((e) =>
        e.tags?.some((t) => selectedTags.includes(t))
      ).length;
    }
    return entries.length;
  }, [entries, scope, filteredEntryIds, dateFrom, dateTo, selectedTags]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setError(null);
    setLastManifest(null);

    try {
      const result = await exportJournalToZip(
        {
          scope,
          dateFrom: scope === "date_range" ? dateFrom : undefined,
          dateTo: scope === "date_range" ? dateTo : undefined,
          tags: scope === "tags" ? selectedTags : undefined,
          entryIds: scope === "filtered" ? filteredEntryIds : undefined,
          includeAttachments,
        },
        (state) => setProgress(state)
      );

      triggerBrowserDownload(result.blob, result.filename);
      setLastManifest(result.manifest);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not build the ZIP archive right now."
      );
      setProgress(null);
    } finally {
      setIsExporting(false);
    }
  };

  const scopeOptions: { value: ExportScope; label: string }[] = [
    { value: "all", label: `All entries (${entries.length})` },
    ...(hasFilteredSubset
      ? [
          {
            value: "filtered" as const,
            label: `Current filtered view (${filteredEntryIds!.length})`,
          },
        ]
      : []),
    { value: "date_range", label: "Date range" },
    ...(availableTags.length > 0
      ? [{ value: "tags" as const, label: "By tag" }]
      : []),
  ];

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isExporting) {
          setOpen(nextOpen);
          if (!nextOpen) {
            setError(null);
          }
        }
      }}
    >
      <DialogTrigger
        render={<Button type="button" variant={triggerVariant} />}
      >
        <Download data-icon="inline-start" />
        <span>{triggerLabel}</span>
      </DialogTrigger>

      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2 text-primary">
            <FileArchive className="size-4 shrink-0" aria-hidden="true" />
            <span className="text-xs font-medium uppercase tracking-wider">
              Offline ZIP backup
            </span>
          </div>
          <DialogTitle className="font-serif text-xl font-medium">
            Export journal archive
          </DialogTitle>
          <DialogDescription>
            Creates a portable ZIP file directly in your browser with Markdown
            entries, attached photos from local storage, and a manifest.json.
          </DialogDescription>
        </DialogHeader>

        {/* Export scope */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-text-secondary">
            What to export
          </span>
          <div className="flex flex-wrap gap-1.5">
            {scopeOptions.map((opt) => {
              const selected = scope === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isExporting}
                  aria-pressed={selected}
                  onClick={() => setScope(opt.value)}
                  className={cn(
                    "inline-flex min-h-10 sm:min-h-9 items-center rounded-lg border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                    selected
                      ? "border-primary/40 bg-accent text-accent-foreground"
                      : "border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-foreground"
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional date range inputs */}
        {scope === "date_range" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="export-date-from"
                className="text-xs font-medium text-text-secondary"
              >
                From date
              </label>
              <input
                id="export-date-from"
                type="date"
                value={dateFrom}
                disabled={isExporting}
                onChange={(e) => setDateFrom(e.target.value)}
                className="min-h-10 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="export-date-to"
                className="text-xs font-medium text-text-secondary"
              >
                To date
              </label>
              <input
                id="export-date-to"
                type="date"
                value={dateTo}
                disabled={isExporting}
                onChange={(e) => setDateTo(e.target.value)}
                className="min-h-10 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              />
            </div>
          </div>
        )}

        {/* Optional tag selection */}
        {scope === "tags" && availableTags.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-text-secondary">
              Select tags to include
            </span>
            <div className="flex flex-wrap gap-1.5">
              {availableTags.map((tag) => {
                const selected = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    disabled={isExporting}
                    aria-pressed={selected}
                    onClick={() => toggleTag(tag)}
                    className={cn(
                      "inline-flex min-h-9 items-center rounded-lg border px-2.5 text-xs font-medium transition-colors",
                      selected
                        ? "border-primary/40 bg-accent text-accent-foreground"
                        : "border-border bg-surface text-text-secondary hover:bg-surface-hover"
                    )}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Attachments toggle */}
        <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border bg-surface p-3 text-sm">
          <input
            type="checkbox"
            checked={includeAttachments}
            disabled={isExporting}
            onChange={(e) => setIncludeAttachments(e.target.checked)}
            className="mt-0.5 size-4 accent-primary"
          />
          <div className="flex flex-col gap-0.5">
            <span className="font-medium text-foreground">
              Include attached photographs
            </span>
            <span className="text-xs leading-relaxed text-text-secondary">
              Packages local image Blobs offline without uploading to any
              server. Any unavailable remote photo is listed in manifest.json.
            </span>
          </div>
        </label>

        {/* Progress bar */}
        {progress && isExporting && (
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-secondary/40 p-3">
            <div className="flex items-center justify-between text-xs text-text-secondary">
              <span>{progress.message}</span>
              <span className="font-medium text-foreground">
                {progress.percent}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-150"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}

        {/* Error state */}
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-status-failed-soft px-3.5 py-2.5 text-xs text-status-failed"
          >
            {error}
          </div>
        )}

        {/* Success state */}
        {lastManifest && !isExporting && (
          <div
            role="status"
            className="flex flex-col gap-2 rounded-lg border border-primary/25 bg-accent/55 p-3.5 text-xs text-foreground"
          >
            <div className="flex items-center gap-2 font-medium text-accent-foreground">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              <span>
                Downloaded {lastManifest.entryCount}{" "}
                {lastManifest.entryCount === 1 ? "entry" : "entries"} and{" "}
                {lastManifest.exportedAttachments}{" "}
                {lastManifest.exportedAttachments === 1 ? "photo" : "photos"}.
              </span>
            </div>
            {lastManifest.attachmentFailures.length > 0 && (
              <div className="flex items-start gap-1.5 text-status-pending">
                <AlertTriangle
                  className="mt-0.5 size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {lastManifest.attachmentFailures.length}{" "}
                  {lastManifest.attachmentFailures.length === 1
                    ? "attachment was"
                    : "attachments were"}{" "}
                  unavailable locally and recorded in manifest.json.
                </span>
              </div>
            )}
          </div>
        )}

        <Separator />

        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-text-muted">
            {estimatedCount} {estimatedCount === 1 ? "entry" : "entries"} ready
            to archive
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={isExporting}
              onClick={() => setOpen(false)}
            >
              Close
            </Button>
            <Button
              type="button"
              disabled={isExporting || estimatedCount === 0}
              onClick={() => void handleExport()}
            >
              {isExporting ? (
                <Loader2
                  className="motion-safe:animate-spin"
                  data-icon="inline-start"
                />
              ) : (
                <Download data-icon="inline-start" />
              )}
              <span>{isExporting ? "Exporting…" : "Download ZIP"}</span>
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
