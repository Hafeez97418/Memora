import imageCompression from "browser-image-compression";
import type { AddAttachmentInput } from "@/lib/db/attachment-repository";

const ACCEPTED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
]);

const MAX_INPUT_FILE_BYTES = 25 * 1024 * 1024; // 25 MB raw input ceiling
const COMPRESSED_MAX_DIMENSION = 1920;
const COMPRESSED_MAX_SIZE_MB = 1.2;
const THUMBNAIL_MAX_DIMENSION = 300;

let cachedWebPSupport: boolean | null = null;

export function supportsWebPEncoding(): boolean {
  if (cachedWebPSupport !== null) return cachedWebPSupport;
  if (typeof document === "undefined") return false;

  try {
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 2;
    const dataUrl = canvas.toDataURL("image/webp");
    cachedWebPSupport = dataUrl.startsWith("data:image/webp");
    return cachedWebPSupport;
  } catch {
    cachedWebPSupport = false;
    return false;
  }
}

export function isSupportedImageFile(file: File): boolean {
  if (file.type && ACCEPTED_IMAGE_TYPES.has(file.type.toLowerCase())) {
    return true;
  }
  // Fallback check by extension when browsers omit MIME type on drag/drop
  return /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(file.name);
}

interface DecodedImage {
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImageBlob(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise<DecodedImage>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode the selected image file."));
    };
    img.src = objectUrl;
  });
}

async function createThumbnailAndDimensions(
  blob: Blob,
  preferWebP: boolean
): Promise<{ width: number; height: number; thumbDataUrl: string }> {
  const decoded = await decodeImageBlob(blob);

  try {
    const { width, height, source } = decoded;
    const scale = Math.min(
      1,
      THUMBNAIL_MAX_DIMENSION / Math.max(width, height, 1)
    );
    const thumbWidth = Math.max(1, Math.round(width * scale));
    const thumbHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = thumbWidth;
    canvas.height = thumbHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not initialize canvas for thumbnail generation.");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, thumbWidth, thumbHeight);

    const thumbMime = preferWebP ? "image/webp" : "image/jpeg";
    const thumbDataUrl = canvas.toDataURL(thumbMime, 0.78);

    return { width, height, thumbDataUrl };
  } finally {
    decoded.cleanup();
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

/**
 * Validates, compresses (converting to WebP when supported), measures dimensions,
 * and generates a 300px thumbnail for local IndexedDB storage.
 */
export async function processImageForLocalStorage(
  file: File
): Promise<AddAttachmentInput> {
  if (!isSupportedImageFile(file)) {
    throw new Error(
      `“${file.name}” is not a supported image format. Please choose a JPEG, PNG, WebP, GIF, or AVIF photo.`
    );
  }

  if (file.size === 0) {
    throw new Error(`“${file.name}” appears to be empty.`);
  }

  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error(
      `“${file.name}” exceeds the 25 MB limit. Please select a smaller image.`
    );
  }

  const webpSupported = supportsWebPEncoding();
  const targetMimeType = webpSupported ? "image/webp" : "image/jpeg";

  // Yield one tick before compressing so UI progress feedback paints smoothly
  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  let compressedBlob: Blob;
  try {
    // Use local in-browser compression (no external CDN worker importScripts)
    // so image compression works 100% offline and privately.
    compressedBlob = await imageCompression(file, {
      maxSizeMB: COMPRESSED_MAX_SIZE_MB,
      maxWidthOrHeight: COMPRESSED_MAX_DIMENSION,
      useWebWorker: false,
      fileType: targetMimeType,
      initialQuality: 0.82,
    });
  } catch (err) {
    const detail =
      err instanceof Error ? err.message : "Compression failed";
    throw new Error(`Could not compress “${file.name}”: ${detail}`);
  }

  const finalMimeType = compressedBlob.type || targetMimeType;
  const { width, height, thumbDataUrl } = await createThumbnailAndDimensions(
    compressedBlob,
    webpSupported
  );

  // Strip extension for a clean default alt label
  const cleanAlt = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " ");

  return {
    local_blob: compressedBlob,
    local_thumb_data_url: thumbDataUrl,
    mime_type: finalMimeType,
    width,
    height,
    file_size_bytes: compressedBlob.size,
    alt_text: cleanAlt || "Journal photo",
  };
}
