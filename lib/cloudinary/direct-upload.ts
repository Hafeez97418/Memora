import { ensureDatabaseOpen, type MemoraDatabase } from "@/lib/db/database";
import { enqueueAttachmentMutationInTx } from "@/lib/sync/mutation-queue";
import {
  computeNextRetryIso,
  hasExceededMaxAttempts,
  isRetryableHttpStatus,
  parseRetryAfterMs,
} from "@/lib/sync/retry-policy";
import type {
  CloudinarySignedUploadResponse,
  CloudinaryUploadApiResponse,
} from "@/lib/cloudinary/types";
import type { LocalEntryAttachment } from "@/lib/types/journal";

const MAX_UPLOADS_PER_CYCLE = 5;

export interface UploadPendingAttachmentsResult {
  attemptedCount: number;
  uploadedCount: number;
  failedCount: number;
  retryScheduledCount: number;
  authRequired: boolean;
  networkError: boolean;
  nextRetryAt: string | null;
}

/**
 * Recovers any attachment uploads interrupted mid-flight by a browser refresh or crash.
 * Must be called under the exclusive sync lock before claiming pending uploads.
 */
export async function recoverStaleUploadingAttachments(
  db?: MemoraDatabase
): Promise<number> {
  const database = db ?? (await ensureDatabaseOpen());
  return database.transaction("rw", database.attachments, async () => {
    const stuck = await database.attachments
      .where("upload_state")
      .equals("uploading")
      .toArray();

    let recovered = 0;
    for (const att of stuck) {
      if (att.deleted_at !== null) continue;
      if (att.cloudinary_url) {
        await database.attachments.update(att.id, {
          upload_state: "uploaded",
          upload_error: null,
          upload_next_retry_at: null,
        });
      } else {
        await database.attachments.update(att.id, {
          upload_state: "pending_upload",
          upload_next_retry_at: null,
        });
      }
      recovered += 1;
    }
    return recovered;
  });
}

async function scheduleUploadRetryOrFail(
  db: MemoraDatabase,
  attachmentId: string,
  attemptCount: number,
  options: {
    message: string;
    retryable: boolean;
    retryAfterMs?: number | null;
  }
): Promise<{ failed: boolean; nextRetryAt: string | null }> {
  const shouldFail =
    !options.retryable || hasExceededMaxAttempts(attemptCount);

  if (shouldFail) {
    await db.attachments.update(attachmentId, {
      upload_state: "upload_failed",
      upload_next_retry_at: null,
      upload_error: options.message,
    });
    return { failed: true, nextRetryAt: null };
  }

  const nextRetryAt = computeNextRetryIso(attemptCount, {
    retryAfterMs: options.retryAfterMs,
  });
  await db.attachments.update(attachmentId, {
    upload_state: "pending_upload",
    upload_next_retry_at: nextRetryAt,
    upload_error: options.message,
  });
  return { failed: false, nextRetryAt };
}

/**
 * Uploads ready local attachments directly from the browser to Cloudinary using
 * server-signed parameters (`POST /api/v1/cloudinary/sign`).
 *
 * Guarantees:
 * - Never sends image binaries to Next.js API routes.
 * - Preserves local `local_blob` and `local_thumb_data_url` in Dexie on both success and failure.
 * - Enqueues cloud metadata synchronization via Phase 6 `sync_mutations` atomically upon upload success.
 */
export async function uploadPendingAttachmentsBatch(options?: {
  db?: MemoraDatabase;
  maxUploads?: number;
  fetchImpl?: typeof fetch;
}): Promise<UploadPendingAttachmentsResult> {
  const db = options?.db ?? (await ensureDatabaseOpen());
  const maxUploads = options?.maxUploads ?? MAX_UPLOADS_PER_CYCLE;
  const fetchFn = options?.fetchImpl ?? fetch;
  const nowIso = new Date().toISOString();

  // Select eligible pending attachments whose parent entry already exists in PostgreSQL
  const allPending = await db.attachments
    .where("upload_state")
    .anyOf(["pending_upload", "local_only"])
    .toArray();

  const candidates: LocalEntryAttachment[] = [];
  for (const att of allPending) {
    if (candidates.length >= maxUploads) break;
    if (att.deleted_at !== null) continue;
    if (att.cloudinary_url) continue;
    if (!(att.local_blob instanceof Blob) || att.local_blob.size === 0) {
      continue;
    }
    if (att.upload_next_retry_at && att.upload_next_retry_at > nowIso) {
      continue;
    }

    const parentEntry = await db.entries.get(att.entry_id);
    if (
      !parentEntry ||
      parentEntry.deleted_at !== null ||
      parentEntry.server_version == null
    ) {
      // Wait until the parent entry has been acknowledged by PostgreSQL
      continue;
    }

    candidates.push(att);
  }

  if (candidates.length === 0) {
    return {
      attemptedCount: 0,
      uploadedCount: 0,
      failedCount: 0,
      retryScheduledCount: 0,
      authRequired: false,
      networkError: false,
      nextRetryAt: null,
    };
  }

  let attemptedCount = 0;
  let uploadedCount = 0;
  let failedCount = 0;
  let retryScheduledCount = 0;
  let authRequired = false;
  let networkError = false;
  let earliestRetryAt: string | null = null;

  for (const att of candidates) {
    const attemptCount = (att.upload_attempts ?? 0) + 1;
    attemptedCount += 1;

    await db.attachments.update(att.id, {
      upload_state: "uploading",
      upload_attempts: attemptCount,
      upload_error: null,
    });

    // 1. Obtain server-generated Cloudinary signature
    let signResponse: Response;
    try {
      signResponse = await fetchFn("/api/v1/cloudinary/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          entryId: att.entry_id,
          attachmentId: att.id,
          mimeType: att.mime_type,
          fileSizeBytes: att.local_blob.size,
          width: att.width,
          height: att.height,
        }),
      });
    } catch {
      const outcome = await scheduleUploadRetryOrFail(
        db,
        att.id,
        attemptCount,
        {
          message: "Could not reach Memora server to authorize photo upload.",
          retryable: true,
        }
      );
      networkError = true;
      if (outcome.failed) failedCount += 1;
      else retryScheduledCount += 1;
      if (
        outcome.nextRetryAt &&
        (!earliestRetryAt || outcome.nextRetryAt < earliestRetryAt)
      ) {
        earliestRetryAt = outcome.nextRetryAt;
      }
      break;
    }

    if (signResponse.status === 401) {
      await db.attachments.update(att.id, {
        upload_state: "pending_upload",
        upload_attempts: Math.max(0, attemptCount - 1),
        upload_next_retry_at: null,
      });
      authRequired = true;
      break;
    }

    if (!signResponse.ok) {
      const retryable = isRetryableHttpStatus(signResponse.status);
      const retryAfterMs = parseRetryAfterMs(
        signResponse.headers.get("Retry-After")
      );
      let errMsg = `Could not authorize photo upload (HTTP ${signResponse.status}).`;
      try {
        const body = (await signResponse.json()) as {
          error?: { message?: string };
        };
        if (body?.error?.message) errMsg = body.error.message;
      } catch {
        // Ignore unparseable body
      }

      const outcome = await scheduleUploadRetryOrFail(
        db,
        att.id,
        attemptCount,
        {
          message: errMsg,
          retryable,
          retryAfterMs,
        }
      );
      if (outcome.failed) failedCount += 1;
      else retryScheduledCount += 1;
      if (
        outcome.nextRetryAt &&
        (!earliestRetryAt || outcome.nextRetryAt < earliestRetryAt)
      ) {
        earliestRetryAt = outcome.nextRetryAt;
      }
      if (retryable) {
        networkError = true;
        break;
      }
      continue;
    }

    let signed: CloudinarySignedUploadResponse;
    try {
      signed = (await signResponse.json()) as CloudinarySignedUploadResponse;
    } catch {
      const outcome = await scheduleUploadRetryOrFail(
        db,
        att.id,
        attemptCount,
        {
          message: "Received invalid upload signature response.",
          retryable: true,
        }
      );
      if (outcome.failed) failedCount += 1;
      else retryScheduledCount += 1;
      continue;
    }

    // 2. Upload compressed Blob directly from browser to Cloudinary
    const formData = new FormData();
    formData.append("file", att.local_blob, `${att.id}.webp`);
    formData.append("api_key", signed.apiKey);
    formData.append("timestamp", String(signed.timestamp));
    formData.append("signature", signed.signature);
    formData.append("folder", signed.folder);
    formData.append("public_id", signed.publicId);
    formData.append("overwrite", "true");
    formData.append("unique_filename", "false");

    let cloudResponse: Response;
    try {
      cloudResponse = await fetchFn(signed.uploadUrl, {
        method: "POST",
        body: formData,
      });
    } catch {
      const outcome = await scheduleUploadRetryOrFail(
        db,
        att.id,
        attemptCount,
        {
          message: "Photo upload interrupted. Will retry automatically.",
          retryable: true,
        }
      );
      networkError = true;
      if (outcome.failed) failedCount += 1;
      else retryScheduledCount += 1;
      if (
        outcome.nextRetryAt &&
        (!earliestRetryAt || outcome.nextRetryAt < earliestRetryAt)
      ) {
        earliestRetryAt = outcome.nextRetryAt;
      }
      break;
    }

    if (!cloudResponse.ok) {
      const retryable = isRetryableHttpStatus(cloudResponse.status);
      const retryAfterMs = parseRetryAfterMs(
        cloudResponse.headers.get("Retry-After")
      );
      let errMsg = `Cloud photo upload failed (HTTP ${cloudResponse.status}).`;
      try {
        const body = (await cloudResponse.json()) as {
          error?: { message?: string };
        };
        if (body?.error?.message) errMsg = body.error.message;
      } catch {
        // Ignore unparseable body
      }

      const outcome = await scheduleUploadRetryOrFail(
        db,
        att.id,
        attemptCount,
        {
          message: errMsg,
          retryable,
          retryAfterMs,
        }
      );
      if (outcome.failed) failedCount += 1;
      else retryScheduledCount += 1;
      if (
        outcome.nextRetryAt &&
        (!earliestRetryAt || outcome.nextRetryAt < earliestRetryAt)
      ) {
        earliestRetryAt = outcome.nextRetryAt;
      }
      if (retryable) {
        networkError = true;
        break;
      }
      continue;
    }

    let uploaded: CloudinaryUploadApiResponse;
    try {
      uploaded = (await cloudResponse.json()) as CloudinaryUploadApiResponse;
    } catch {
      const outcome = await scheduleUploadRetryOrFail(
        db,
        att.id,
        attemptCount,
        {
          message: "Cloudinary returned an unreadable upload response.",
          retryable: true,
        }
      );
      if (outcome.failed) failedCount += 1;
      else retryScheduledCount += 1;
      continue;
    }

    if (
      !uploaded.public_id ||
      !uploaded.secure_url ||
      !uploaded.secure_url.startsWith("https://")
    ) {
      const outcome = await scheduleUploadRetryOrFail(
        db,
        att.id,
        attemptCount,
        {
          message: "Cloudinary response was missing secure asset metadata.",
          retryable: false,
        }
      );
      if (outcome.failed) failedCount += 1;
      continue;
    }

    // 3. Persist cloud metadata locally + enqueue Phase 6 metadata sync atomically
    const uploadedAtIso = new Date().toISOString();
    let deletedWhileUploading = false;

    await db.transaction(
      "rw",
      [db.attachments, db.sync_mutations],
      async () => {
        const current = await db.attachments.get(att.id);
        if (!current || current.deleted_at !== null) {
          deletedWhileUploading = true;
          if (current) {
            await db.attachments.update(att.id, {
              cloudinary_public_id: uploaded.public_id,
              cloudinary_url: uploaded.secure_url,
              upload_state: "uploaded",
              uploaded_at: uploadedAtIso,
              upload_error: null,
              upload_next_retry_at: null,
            });
          }
          return;
        }

        const updatedAttachment: LocalEntryAttachment = {
          ...current,
          cloudinary_public_id: uploaded.public_id,
          cloudinary_url: uploaded.secure_url,
          width:
            typeof uploaded.width === "number" && uploaded.width > 0
              ? uploaded.width
              : current.width,
          height:
            typeof uploaded.height === "number" && uploaded.height > 0
              ? uploaded.height
              : current.height,
          file_size_bytes:
            typeof uploaded.bytes === "number" && uploaded.bytes >= 0
              ? uploaded.bytes
              : current.file_size_bytes,
          upload_state: "uploaded",
          uploaded_at: uploadedAtIso,
          upload_error: null,
          upload_next_retry_at: null,
          // Keep metadata sync state strictly separate from Cloudinary upload state
          server_synced: false,
        };

        await db.attachments.put(updatedAttachment);
        await enqueueAttachmentMutationInTx(db.sync_mutations, {
          attachment: updatedAttachment,
          operation: current.server_synced ? "update" : "create",
        });
      }
    );

    if (deletedWhileUploading) {
      // Best-effort server cleanup if attachment was removed while upload was in-flight
      void fetchFn(`/api/v1/cloudinary/assets/${encodeURIComponent(att.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
        cache: "no-store",
      }).catch(() => {});
    } else {
      uploadedCount += 1;
    }
  }

  return {
    attemptedCount,
    uploadedCount,
    failedCount,
    retryScheduledCount,
    authRequired,
    networkError,
    nextRetryAt: earliestRetryAt,
  };
}
