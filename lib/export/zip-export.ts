import JSZip from "jszip";
import { ensureDatabaseOpen, type MemoraDatabase } from "@/lib/db/database";
import type {
  LocalEntryAttachment,
  LocalJournalEntry,
} from "@/lib/types/journal";
import { normalizeTagName } from "@/lib/validation/tags";
import { getTodayLocalIsoDate } from "@/lib/journal/calendar-service";
import {
  buildAttachmentArchiveFilename,
  buildUniqueEntryFilename,
  formatEntryAsMarkdown,
  type ExportAttachmentReference,
} from "./markdown-export";
import type {
  ExportAttachmentFailure,
  ExportManifest,
  ExportManifestEntrySummary,
  ExportOptions,
  ExportProgressState,
  ZipExportResult,
} from "./export-types";

const EXPORT_ROOT_DIR = "memora-export";
const CHUNK_YIELD_INTERVAL = 5;

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function selectEntriesForExport(
  entries: LocalJournalEntry[],
  options: ExportOptions
): LocalJournalEntry[] {
  const active = entries
    .filter((e) => e.deleted_at === null)
    .sort((a, b) => {
      const byDate = b.entry_date.localeCompare(a.entry_date);
      if (byDate !== 0) return byDate;
      return b.updated_at.localeCompare(a.updated_at);
    });

  if (options.scope === "all") {
    return active;
  }

  if (options.scope === "filtered" && options.entryIds) {
    const allowed = new Set(options.entryIds);
    return active.filter((e) => allowed.has(e.id));
  }

  if (options.scope === "date_range") {
    return active.filter((e) => {
      if (options.dateFrom && e.entry_date < options.dateFrom) return false;
      if (options.dateTo && e.entry_date > options.dateTo) return false;
      return true;
    });
  }

  if (options.scope === "tags") {
    const targetTags = (options.tags ?? [])
      .map(normalizeTagName)
      .filter(Boolean);
    if (targetTags.length === 0) return active;
    return active.filter((e) => {
      const entryTags = new Set((e.tags ?? []).map(normalizeTagName));
      return targetTags.some((t) => entryTags.has(t));
    });
  }

  return active;
}

async function resolveAttachmentBinary(
  attachment: LocalEntryAttachment,
  fetchImpl: typeof fetch
): Promise<{ data: ArrayBuffer | Blob | null; failureReason?: string }> {
  // Always prefer local Dexie Blob binary first (works 100% offline)
  if (attachment.local_blob instanceof Blob && attachment.local_blob.size > 0) {
    return { data: attachment.local_blob };
  }

  // Fallback for cloud-synced attachments on a second device when online
  const cloudUrl = attachment.cloudinary_url;
  if (!cloudUrl) {
    return {
      data: null,
      failureReason: "Local image binary missing and no cloud URL recorded.",
    };
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return {
      data: null,
      failureReason:
        "Device is offline and image binary is not cached locally on this device.",
    };
  }

  try {
    const response = await fetchImpl(cloudUrl, { mode: "cors" });
    if (!response.ok) {
      return {
        data: null,
        failureReason: `Cloud media request returned HTTP ${response.status}.`,
      };
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      return {
        data: null,
        failureReason: "Cloud media response was empty.",
      };
    }
    return { data: blob };
  } catch {
    return {
      data: null,
      failureReason: "Could not retrieve cloud attachment over the network.",
    };
  }
}

/**
 * Pure archive builder that accepts entries + attachments directly (ideal for unit testing
 * and browser execution) and produces a structured JSZip archive with manifest.json,
 * Markdown entries, and binary attachments.
 */
export async function buildZipArchiveFromData(params: {
  entries: LocalJournalEntry[];
  attachments: LocalEntryAttachment[];
  options: ExportOptions;
  onProgress?: (progress: ExportProgressState) => void;
  fetchImpl?: typeof fetch;
}): Promise<ZipExportResult> {
  const { options, onProgress } = params;
  const fetchFn = params.fetchImpl ?? fetch;

  const selectedEntries = selectEntriesForExport(params.entries, options);
  const selectedIds = new Set(selectedEntries.map((e) => e.id));

  const attachmentsByEntry = new Map<string, LocalEntryAttachment[]>();
  let totalAttachments = 0;

  if (options.includeAttachments) {
    for (const att of params.attachments) {
      if (att.deleted_at !== null || !selectedIds.has(att.entry_id)) continue;
      const bucket = attachmentsByEntry.get(att.entry_id) ?? [];
      bucket.push(att);
      attachmentsByEntry.set(att.entry_id, bucket);
      totalAttachments += 1;
    }
    for (const bucket of attachmentsByEntry.values()) {
      bucket.sort((a, b) => a.sort_order - b.sort_order);
    }
  }

  onProgress?.({
    phase: "preparing",
    percent: 5,
    message: `Preparing ${selectedEntries.length} ${selectedEntries.length === 1 ? "entry" : "entries"}…`,
    processedEntries: 0,
    totalEntries: selectedEntries.length,
    processedAttachments: 0,
    totalAttachments,
  });

  const zip = new JSZip();
  const rootFolder = zip.folder(EXPORT_ROOT_DIR);
  const entriesFolder = rootFolder?.folder("entries");
  const attachmentsFolder = rootFolder?.folder("attachments");

  if (!rootFolder || !entriesFolder || !attachmentsFolder) {
    throw new Error("Could not initialize ZIP archive folders.");
  }

  const usedFilenames = new Set<string>();
  const manifestEntries: ExportManifestEntrySummary[] = [];
  const attachmentFailures: ExportAttachmentFailure[] = [];

  let processedEntries = 0;
  let processedAttachments = 0;
  let exportedAttachments = 0;

  for (const entry of selectedEntries) {
    const entryAtts = attachmentsByEntry.get(entry.id) ?? [];
    const attachmentRefs: ExportAttachmentReference[] = [];

    if (options.includeAttachments && entryAtts.length > 0) {
      const entryAttDir = attachmentsFolder.folder(entry.id);

      for (const att of entryAtts) {
        const attFilename = buildAttachmentArchiveFilename(att);
        const relativePath = `../attachments/${entry.id}/${attFilename}`;
        const resolved = await resolveAttachmentBinary(att, fetchFn);

        if (resolved.data && entryAttDir) {
          // Pass Blob/ArrayBuffer directly as binary (never Base64)
          entryAttDir.file(attFilename, resolved.data, { binary: true });
          exportedAttachments += 1;
          attachmentRefs.push({
            attachment: att,
            relativePath,
            exported: true,
          });
        } else {
          const reason =
            resolved.failureReason ?? "Attachment could not be exported.";
          attachmentFailures.push({
            attachmentId: att.id,
            entryId: entry.id,
            filename: attFilename,
            reason,
          });
          attachmentRefs.push({
            attachment: att,
            relativePath,
            exported: false,
            failureReason: reason,
          });
        }

        processedAttachments += 1;
        if (processedAttachments % CHUNK_YIELD_INTERVAL === 0) {
          const pct = Math.min(
            75,
            15 +
              Math.round(
                ((processedEntries + processedAttachments) /
                  Math.max(1, selectedEntries.length + totalAttachments)) *
                  60
              )
          );
          onProgress?.({
            phase: "attachments",
            percent: pct,
            message: `Packaging photo ${processedAttachments} of ${totalAttachments}…`,
            processedEntries,
            totalEntries: selectedEntries.length,
            processedAttachments,
            totalAttachments,
          });
          await yieldToMainThread();
        }
      }
    }

    const mdFilename = buildUniqueEntryFilename(entry, usedFilenames);
    const mdContent = formatEntryAsMarkdown(entry, attachmentRefs);
    entriesFolder.file(mdFilename, mdContent);

    manifestEntries.push({
      id: entry.id,
      title: entry.title.trim() || "Untitled entry",
      entryDate: entry.entry_date,
      filePath: `entries/${mdFilename}`,
      tags: entry.tags ?? [],
      locationName: entry.location_name?.trim() || null,
      attachmentCount: entryAtts.length,
    });

    processedEntries += 1;
    if (
      processedEntries % CHUNK_YIELD_INTERVAL === 0 ||
      processedEntries === selectedEntries.length
    ) {
      const pct = Math.min(
        80,
        10 +
          Math.round(
            ((processedEntries + processedAttachments) /
              Math.max(1, selectedEntries.length + totalAttachments)) *
              68
          )
      );
      onProgress?.({
        phase: "entries",
        percent: pct,
        message: `Exported ${processedEntries} of ${selectedEntries.length} ${selectedEntries.length === 1 ? "entry" : "entries"}…`,
        processedEntries,
        totalEntries: selectedEntries.length,
        processedAttachments,
        totalAttachments,
      });
      await yieldToMainThread();
    }
  }

  const manifest: ExportManifest = {
    app: "Memora",
    exportVersion: "1.0",
    exportedAt: new Date().toISOString(),
    entryCount: selectedEntries.length,
    totalAttachments,
    exportedAttachments,
    filters: {
      scope: options.scope,
      dateFrom: options.dateFrom || null,
      dateTo: options.dateTo || null,
      tags: (options.tags ?? []).map(normalizeTagName).filter(Boolean),
      includeAttachments: options.includeAttachments,
    },
    attachmentFailures,
    entries: manifestEntries,
  };

  rootFolder.file("manifest.json", JSON.stringify(manifest, null, 2));

  onProgress?.({
    phase: "packaging",
    percent: 88,
    message: "Generating ZIP archive…",
    processedEntries,
    totalEntries: selectedEntries.length,
    processedAttachments,
    totalAttachments,
  });

  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const dateStamp = getTodayLocalIsoDate();
  const filename = `memora-export-${dateStamp}.zip`;

  onProgress?.({
    phase: "complete",
    percent: 100,
    message: `Export ready (${selectedEntries.length} ${selectedEntries.length === 1 ? "entry" : "entries"}, ${exportedAttachments} ${exportedAttachments === 1 ? "photo" : "photos"}).`,
    processedEntries,
    totalEntries: selectedEntries.length,
    processedAttachments,
    totalAttachments,
  });

  return { blob, filename, manifest };
}

/**
 * Exports entries and attachments directly from the active account's Dexie database
 * into a downloadable client-side ZIP archive.
 */
export async function exportJournalToZip(
  options: ExportOptions,
  onProgress?: (progress: ExportProgressState) => void,
  database?: MemoraDatabase
): Promise<ZipExportResult> {
  const db = database ?? (await ensureDatabaseOpen());
  const [entries, attachments] = await Promise.all([
    db.entries.toArray(),
    options.includeAttachments ? db.attachments.toArray() : Promise.resolve([]),
  ]);

  return buildZipArchiveFromData({
    entries,
    attachments,
    options,
    onProgress,
  });
}

/**
 * Triggers a browser download for a generated Blob and immediately cleans up the Object URL.
 */
export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

/**
 * Exports a single attachment directly to the user's device (offline-first via local Blob).
 */
export async function downloadSingleAttachment(
  attachment: LocalEntryAttachment
): Promise<void> {
  const filename = buildAttachmentArchiveFilename(attachment);
  const resolved = await resolveAttachmentBinary(attachment, fetch);
  if (!resolved.data) {
    throw new Error(
      resolved.failureReason ?? "Could not download this attachment."
    );
  }
  const blob =
    resolved.data instanceof Blob
      ? resolved.data
      : new Blob([resolved.data], { type: attachment.mime_type });
  triggerBrowserDownload(blob, filename);
}
