import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import {
  db,
  entries,
  entryAttachments,
  type MemoraPgDatabase,
} from "@/lib/db/index";
import {
  AuthorizationError,
  getTimelineMembership,
} from "@/lib/auth/timeline-access";
import { ValidationError } from "@/lib/validation/common";
import { MAX_ATTACHMENTS_PER_ENTRY } from "@/lib/db/schema";
import type { CloudinarySignRequestInput } from "@/lib/validation/cloudinary";
import { generateSignedUploadParams } from "./server";
import type { CloudinarySignedUploadResponse } from "./types";

/**
 * Validates that `userId` is authorized to attach media to `input.entryId`
 * and returns Cloudinary signed direct-upload parameters.
 *
 * Security invariants:
 * - Derives `userId` strictly from the authenticated server session.
 * - Rejects missing or deleted entries (404).
 * - Rejects non-members / other users' private timelines (404).
 * - Rejects viewers and non-author contributors (403).
 * - Never trusts client-supplied folders or public IDs.
 * - Never returns `CLOUDINARY_API_SECRET`.
 */
export async function createSignedAttachmentUpload(
  userId: string,
  input: CloudinarySignRequestInput,
  database: MemoraPgDatabase = db
): Promise<CloudinarySignedUploadResponse> {
  const [entry] = await database
    .select()
    .from(entries)
    .where(and(eq(entries.id, input.entryId), isNull(entries.deletedAt)))
    .limit(1);

  if (!entry) {
    throw new AuthorizationError(404, "Journal entry not found.");
  }

  const membershipCtx = await getTimelineMembership(
    entry.timelineId,
    userId,
    database
  );
  if (!membershipCtx) {
    throw new AuthorizationError(404, "Journal entry not found.");
  }

  const role = membershipCtx.membership.role;
  const canAttach =
    role === "owner" || (role === "contributor" && entry.authorId === userId);

  if (!canAttach) {
    throw new AuthorizationError(
      403,
      "You do not have permission to attach photos to this entry."
    );
  }

  // Enforce per-entry attachment cap while allowing idempotent retries of an existing attachmentId
  const activeAttachments = await database
    .select({ id: entryAttachments.id })
    .from(entryAttachments)
    .where(
      and(
        eq(entryAttachments.entryId, entry.id),
        isNull(entryAttachments.deletedAt)
      )
    );

  const alreadyExists = activeAttachments.some(
    (att) => att.id === input.attachmentId
  );

  if (!alreadyExists && activeAttachments.length >= MAX_ATTACHMENTS_PER_ENTRY) {
    throw new ValidationError(
      `Each journal entry can include at most ${MAX_ATTACHMENTS_PER_ENTRY} photos.`
    );
  }

  return generateSignedUploadParams({
    userId,
    entryId: entry.id,
    attachmentId: input.attachmentId,
  });
}
