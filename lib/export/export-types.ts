export type ExportScope = "all" | "date_range" | "tags" | "filtered";

export interface ExportOptions {
  scope: ExportScope;
  dateFrom?: string;
  dateTo?: string;
  tags?: string[];
  entryIds?: string[];
  includeAttachments: boolean;
}

export interface ExportProgressState {
  phase:
    | "preparing"
    | "entries"
    | "attachments"
    | "packaging"
    | "complete"
    | "error";
  percent: number;
  message: string;
  processedEntries: number;
  totalEntries: number;
  processedAttachments: number;
  totalAttachments: number;
}

export interface ExportAttachmentFailure {
  attachmentId: string;
  entryId: string;
  filename: string;
  reason: string;
}

export interface ExportManifestEntrySummary {
  id: string;
  title: string;
  entryDate: string;
  filePath: string;
  tags: string[];
  locationName: string | null;
  attachmentCount: number;
}

export interface ExportManifest {
  app: "Memora";
  exportVersion: "1.0";
  exportedAt: string;
  entryCount: number;
  totalAttachments: number;
  exportedAttachments: number;
  filters: {
    scope: ExportScope;
    dateFrom: string | null;
    dateTo: string | null;
    tags: string[];
    includeAttachments: boolean;
  };
  attachmentFailures: ExportAttachmentFailure[];
  entries: ExportManifestEntrySummary[];
}

export interface ZipExportResult {
  blob: Blob;
  filename: string;
  manifest: ExportManifest;
}
