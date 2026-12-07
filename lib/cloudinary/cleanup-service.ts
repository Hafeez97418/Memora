import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import {
  db,
  entries,
  entryAttachments,
  syncChanges,
  type MemoraPgDatabase,
} from "@/lib/db/index";
import {
  AuthorizationError,
  getTimelineMembership,
} from "@/lib/auth/timeline-access";
import { destroyCloudinaryAsset } from "./server";

export interface AttachmentCleanupCandidate {
  attachmentId: string;
  cloudinaryPublicId: string;
}

export interface AttachmentCleanupOutcome {
  attachmentId: string;
  publicId: string;
  cloudinaryDeleted: boolean;
  result: string;
}

/**
 * Deletes Cloudinary assets server-side for already-tombstoned attachment records.
 *
 * Never removes database tombstones. If Cloudinary temporarily fails,
 * `cloudinary_deleted_at` stays null so cleanup can be retried safely later.
 */
export async function cleanupCloudinaryAssets(
  candidates: AttachmentCleanupCandidate[],
  database: MemoraPgDatabase = db
): Promise<AttachmentCleanupOutcome[]> {
  const outcomes: AttachmentCleanupOutcome[] = [];

  for (const item of candidates) {
    if (!item.cloudinaryPublicId) continue;

    try {
      const destroyRes = await destroyCloudinaryAsset(item.cloudinaryPublicId);
      if (destroyRes.deleted) {
        const now = new Date();
        await database
          .update(entryAttachments)
          .set({
            cloudinaryDeletedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(entryAttachments.id, item.attachmentId),
              isNull(entryAttachments.cloudinaryDeletedAt)
            )
          );
      }

      outcomes.push({
        attachmentId: item.attachmentId,
        publicId: item.cloudinaryPublicId,
        cloudinaryDeleted: destroyRes.deleted,
        result: destroyRes.result,
      });
    } catch {
      // Preserve database tombstone; leave cloudinary_deleted_at null for safe retry
      outcomes.push({
        attachmentId: item.attachmentId,
        publicId: item.cloudinaryPublicId,
        cloudinaryDeleted: false,
        result: "error",
      });
    }
  }

  return outcomes;
}

/**
 * Authorized server-side deletion endpoint service for an attachment:
 * 1. Verifies attachment exists and caller has owner/author-contributor rights.
 * 2. Records the database tombstone + `sync_changes` entry atomically (idempotent).
 * 3. Destroys the stored `cloudinary_public_id` server-side (never accepting arbitrary public IDs).
 * 4. Preserves the DB tombstone even if Cloudinary temporarily fails.
 */
export async function deleteAttachmentAndCloudAsset(
  userId: string,
  attachmentId: string,
  database: MemoraPgDatabase = db
): Promise<{
  attachmentId: string;
  deletedAt: string;
  cloudinaryDeleted: boolean;
  cloudinaryResult: string;
}> {
  const rows = await database
    .select({
      attachment: entryAttachments,
      entry: entries,
    })
    .from(entryAttachments)
    .innerJoin(entries, eq(entries.id, entryAttachments.entryId))
    .where(eq(entryAttachments.id, attachmentId))
    .limit(1);

  const match = rows[0];
  if (!match) {
    throw new AuthorizationError(404, "Attachment not found.");
  }

  const membershipCtx = await getTimelineMembership(
    match.entry.timelineId,
    userId,
    database
  );
  if (!membershipCtx) {
    throw new AuthorizationError(404, "Attachment not found.");
  }

  const role = membershipCtx.membership.role;
  const canDelete =
    role === "owner" ||
    (role === "contributor" && match.entry.authorId === userId);

  if (!canDelete) {
    throw new AuthorizationError(
      403,
      "You do not have permission to delete this attachment."
    );
  }

  const now = new Date();
  let effectiveDeletedAt = match.attachment.deletedAt;

  // Step 1: Record durable tombstone + sync_changes atomically before touching Cloudinary
  if (!effectiveDeletedAt) {
    await database.transaction(async (tx) => {
      await tx
        .update(entryAttachments)
        .set({
          deletedAt: now,
          updatedAt: now,
        })
        .where(eq(entryAttachments.id, attachmentId));

      await tx.insert(syncChanges).values({
        timelineId: match.entry.timelineId,
        entityType: "attachment",
        entityId: attachmentId,
        operation: "delete",
        entityVersion: 1,
        changedAt: now,
      });
    });
    effectiveDeletedAt = now;
  }

  // Step 2: Idempotent server-side Cloudinary deletion using stored DB public_id only
  const publicId = match.attachment.cloudinaryPublicId;
  if (!publicId) {
    return {
      attachmentId,
      deletedAt: effectiveDeletedAt.toISOString(),
      cloudinaryDeleted: true,
      cloudinaryResult: "no_cloud_asset",
    };
  }

  if (match.attachment.cloudinaryDeletedAt) {
    return {
      attachmentId,
      deletedAt: effectiveDeletedAt.toISOString(),
      cloudinaryDeleted: true,
      cloudinaryResult: "already_deleted",
    };
  }

  const [outcome] = await cleanupCloudinaryAssets(
    [{ attachmentId, cloudinaryPublicId: publicId }],
    database
  );

  return {
    attachmentId,
    deletedAt: effectiveDeletedAt.toISOString(),
    cloudinaryDeleted: outcome?.cloudinaryDeleted ?? false,
    cloudinaryResult: outcome?.result ?? "error",
  };
}
