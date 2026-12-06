"use client";

import * as React from "react";
import { AlertCircle, X } from "lucide-react";
import { MAX_ATTACHMENTS_PER_ENTRY } from "@/lib/db/schema";

interface ImageUploaderProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  remainingSlots: number;
  disabled?: boolean;
  error: string | null;
  onDismissError: () => void;
  onFilesSelected: (files: File[]) => void;
}

export function ImageUploader({
  inputRef,
  remainingSlots,
  disabled = false,
  error,
  onDismissError,
  onFilesSelected,
}: ImageUploaderProps) {
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;

    const selected = Array.from(fileList);
    // Reset input value so selecting the same file again triggers onChange
    event.target.value = "";
    onFilesSelected(selected);
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp"
        multiple={remainingSlots > 1}
        disabled={disabled || remainingSlots <= 0}
        onChange={handleChange}
        aria-label={`Select up to ${MAX_ATTACHMENTS_PER_ENTRY} photos to attach`}
        className="sr-only"
      />

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-status-failed-soft px-3.5 py-2.5 text-sm text-status-failed"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />
            <p className="leading-snug">{error}</p>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss photo error"
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-status-failed hover:bg-destructive/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
