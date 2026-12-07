"use client";

import * as React from "react";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  CloudAlert,
  CloudCheck,
  Download,
  HardDrive,
  ImageOff,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { LocalEntryAttachment } from "@/lib/types/journal";
import { formatFileSize } from "@/lib/utils/image-compression";
import { MAX_ATTACHMENTS_PER_ENTRY } from "@/lib/db/schema";
import { buildCloudinaryDeliveryUrl } from "@/lib/cloudinary/delivery";
import { downloadSingleAttachment } from "@/lib/export/zip-export";
import { useOnlineStatus } from "@/lib/hooks/use-online-status";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface EntryAttachmentsProps {
  attachments: LocalEntryAttachment[];
  onRemove: (attachmentId: string) => void;
  onReorder?: (orderedIds: string[]) => void;
  onRetryUpload?: (attachmentId: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
}

function getAttachmentStatusMeta(
  attachment: LocalEntryAttachment,
  isOnline: boolean
): {
  label: string;
  toneClass: string;
  icon: "local" | "pending" | "uploading" | "syncing_meta" | "uploaded" | "failed";
} {
  const state = attachment.upload_state ?? "local_only";

  if (state === "upload_failed") {
    return {
      label: "Upload failed",
      toneClass: "text-status-failed",
      icon: "failed",
    };
  }

  if (state === "uploading") {
    return {
      label: "Uploading photo",
      toneClass: "text-status-pending",
      icon: "uploading",
    };
  }

  if (state === "uploaded" || Boolean(attachment.cloudinary_url)) {
    if (attachment.server_synced) {
      return {
        label: "Photo uploaded",
        toneClass: "text-status-synced",
        icon: "uploaded",
      };
    }
    return {
      label: "Syncing photo details",
      toneClass: "text-status-pending",
      icon: "syncing_meta",
    };
  }

  if (!isOnline || state === "local_only") {
    return {
      label: "Saved on this device",
      toneClass: "text-status-info",
      icon: "local",
    };
  }

  return {
    label: "Waiting to upload",
    toneClass: "text-status-pending",
    icon: "pending",
  };
}

function AttachmentStatusIcon({
  kind,
}: {
  kind: "local" | "pending" | "uploading" | "syncing_meta" | "uploaded" | "failed";
}) {
  switch (kind) {
    case "uploaded":
      return <CloudCheck className="size-3 shrink-0" aria-hidden="true" />;
    case "failed":
      return <CloudAlert className="size-3 shrink-0" aria-hidden="true" />;
    case "uploading":
    case "syncing_meta":
      return (
        <RefreshCw
          className="size-3 shrink-0 motion-safe:animate-spin"
          aria-hidden="true"
        />
      );
    case "pending":
      return <Clock className="size-3 shrink-0" aria-hidden="true" />;
    default:
      return <HardDrive className="size-3 shrink-0" aria-hidden="true" />;
  }
}

function LightboxImage({
  attachment,
  objectUrl,
}: {
  attachment: LocalEntryAttachment;
  objectUrl: string | null;
}) {
  const cloudFullUrl = attachment.cloudinary_url
    ? buildCloudinaryDeliveryUrl(attachment.cloudinary_url, "full")
    : "";
  const src = objectUrl || attachment.local_thumb_data_url || cloudFullUrl;
  const hasLocalBlob =
    attachment.local_blob instanceof Blob && attachment.local_blob.size > 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="relative flex max-h-[65vh] w-full items-center justify-center overflow-hidden rounded-lg border border-border bg-secondary/50">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={attachment.alt_text ?? "Attached journal photograph"}
          className="max-h-[65vh] w-auto max-w-full object-contain"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
        <span>
          {attachment.width} &times; {attachment.height} px &middot;{" "}
          {attachment.mime_type.replace("image/", "").toUpperCase()}
        </span>
        <span>
          {formatFileSize(attachment.file_size_bytes)}{" "}
          {hasLocalBlob ? "stored locally" : "delivered from cloud"}
        </span>
      </div>
    </div>
  );
}

export function EntryAttachments({
  attachments,
  onRemove,
  onReorder,
  onRetryUpload,
  disabled = false,
  readOnly = false,
}: EntryAttachmentsProps) {
  const hydrated = useHydrated();
  const onlineRaw = useOnlineStatus();
  const isOnline = hydrated ? onlineRaw : true;

  const [activeLightbox, setActiveLightbox] = React.useState<{
    id: string;
    objectUrl: string;
  } | null>(null);
  const activeUrlRef = React.useRef<string | null>(null);

  const closeLightbox = React.useCallback(() => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
    setActiveLightbox(null);
  }, []);

  const openLightbox = React.useCallback((attachment: LocalEntryAttachment) => {
    const cloudFullUrl = attachment.cloudinary_url
      ? buildCloudinaryDeliveryUrl(attachment.cloudinary_url, "full")
      : "";
    const previewUrl = cloudFullUrl || attachment.local_thumb_data_url || "";
    const hasLocalBinary =
      attachment.local_blob instanceof Blob && attachment.local_blob.size > 0;
    if (!hasLocalBinary && !previewUrl) {
      return;
    }
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
    if (hasLocalBinary) {
      const url = URL.createObjectURL(attachment.local_blob);
      activeUrlRef.current = url;
      setActiveLightbox({ id: attachment.id, objectUrl: url });
    } else {
      setActiveLightbox({ id: attachment.id, objectUrl: previewUrl });
    }
  }, []);

  React.useEffect(() => {
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, []);

  const activeAttachment = React.useMemo(
    () =>
      activeLightbox
        ? (attachments.find((item) => item.id === activeLightbox.id) ?? null)
        : null,
    [attachments, activeLightbox]
  );

  if (attachments.length === 0) {
    return null;
  }

  const moveAttachment = (index: number, direction: -1 | 1) => {
    if (!onReorder) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= attachments.length) return;
    const nextOrder = attachments.map((item) => item.id);
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIndex, 0, moved);
    onReorder(nextOrder);
  };

  return (
    <section
      aria-label="Attached photographs"
      className="flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-medium text-text-secondary">
          Photographs ({attachments.length} of {MAX_ATTACHMENTS_PER_ENTRY})
        </h2>
        <span className="text-xs text-text-muted">
          Saved locally first, synced to cloud
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {attachments.map((attachment, index) => {
          const cloudThumbSrc = attachment.cloudinary_url
            ? buildCloudinaryDeliveryUrl(attachment.cloudinary_url, "card")
            : "";
          const thumbSrc = attachment.local_thumb_data_url || cloudThumbSrc;
          const statusMeta = getAttachmentStatusMeta(attachment, isOnline);
          const isFailed = attachment.upload_state === "upload_failed";

          return (
            <div
              key={attachment.id}
              className="group relative flex flex-col overflow-hidden rounded-lg border border-border bg-secondary/40"
            >
              {thumbSrc ? (
                <button
                  type="button"
                  onClick={() => openLightbox(attachment)}
                  aria-label={`View photo ${index + 1} full size`}
                  className="relative aspect-[4/3] w-full overflow-hidden bg-secondary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={thumbSrc}
                    alt={attachment.alt_text ?? `Attached photo ${index + 1}`}
                    className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                </button>
              ) : (
                <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1.5 bg-secondary/60 px-2 text-center text-xs text-text-muted">
                  <ImageOff className="size-4" aria-hidden="true" />
                  <span>Photo waiting for cloud upload</span>
                </div>
              )}

              <div className="flex flex-col gap-1 border-t border-border/80 bg-surface px-2 py-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span
                    role="status"
                    title={attachment.upload_error ?? statusMeta.label}
                    className={`inline-flex min-w-0 items-center gap-1 text-[11px] font-medium ${statusMeta.toneClass}`}
                  >
                    <AttachmentStatusIcon kind={statusMeta.icon} />
                    <span className="truncate">{statusMeta.label}</span>
                  </span>

                  {isFailed && onRetryUpload && !readOnly && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onRetryUpload(attachment.id)}
                      aria-label={`Retry uploading photo ${index + 1}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <RotateCcw className="size-3" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[11px] text-text-muted">
                    {formatFileSize(attachment.file_size_bytes)}
                  </span>

                  <div className="flex items-center gap-0.5">
                    {!readOnly && onReorder && attachments.length > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={disabled || index === 0}
                          onClick={() => moveAttachment(index, -1)}
                          aria-label={`Move photo ${index + 1} earlier`}
                          className="inline-flex size-7 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30"
                        >
                          <ArrowLeft className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={disabled || index === attachments.length - 1}
                          onClick={() => moveAttachment(index, 1)}
                          aria-label={`Move photo ${index + 1} later`}
                          className="inline-flex size-7 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30"
                        >
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        void downloadSingleAttachment(attachment).catch(
                          () => {}
                        );
                      }}
                      aria-label={`Download photo ${index + 1}`}
                      className="inline-flex size-7 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                    </button>

                    {!readOnly && (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          if (activeLightbox?.id === attachment.id) {
                            closeLightbox();
                          }
                          onRemove(attachment.id);
                        }}
                        aria-label={`Remove photo ${index + 1}`}
                        className="inline-flex size-7 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-status-failed-soft hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Dialog
        open={Boolean(activeAttachment)}
        onOpenChange={(open) => {
          if (!open) closeLightbox();
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {activeAttachment?.alt_text ?? "Journal photograph"}
            </DialogTitle>
            <DialogDescription>
              {activeAttachment?.cloudinary_url
                ? "Synced to cloud storage and preserved locally when uploaded from this device."
                : "Compressed and stored privately in this browser\u2019s local storage."}
            </DialogDescription>
          </DialogHeader>
          {activeAttachment && (
            <LightboxImage
              attachment={activeAttachment}
              objectUrl={activeLightbox?.objectUrl ?? null}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
