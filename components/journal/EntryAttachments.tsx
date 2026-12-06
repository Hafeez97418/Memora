"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, ImageOff, Trash2 } from "lucide-react";
import type { LocalEntryAttachment } from "@/lib/types/journal";
import { formatFileSize } from "@/lib/utils/image-compression";
import { MAX_ATTACHMENTS_PER_ENTRY } from "@/lib/db/schema";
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
  disabled?: boolean;
}

function LightboxImage({
  attachment,
  objectUrl,
}: {
  attachment: LocalEntryAttachment;
  objectUrl: string | null;
}) {
  const src = objectUrl ?? attachment.local_thumb_data_url;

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
        <span>{formatFileSize(attachment.file_size_bytes)} stored locally</span>
      </div>
    </div>
  );
}

export function EntryAttachments({
  attachments,
  onRemove,
  onReorder,
  disabled = false,
}: EntryAttachmentsProps) {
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
    const previewUrl =
      attachment.cloudinary_url || attachment.local_thumb_data_url || "";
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
          Compressed and stored locally
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {attachments.map((attachment, index) => {
          const thumbSrc =
            attachment.local_thumb_data_url || attachment.cloudinary_url || "";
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
                <span>Photo synced from another device</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-1 border-t border-border/80 bg-surface px-2 py-1">
              <span className="truncate text-[11px] text-text-muted">
                {formatFileSize(attachment.file_size_bytes)}
              </span>

              <div className="flex items-center gap-0.5">
                {onReorder && attachments.length > 1 && (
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
              {activeAttachment?.alt_text || "Attached photograph"}
            </DialogTitle>
            <DialogDescription>
              Saved offline in your browser&apos;s local notebook storage.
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
