import "server-only";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  db,
  entries,
  entryAttachments,
  entryTags,
  syncChanges,
  syncMutationReceipts,
  tags,
  timelines,
  users,
  type MemoraPgDatabase,
} from "@/lib/db/index";
import {
  AuthorizationError,
  getTimelineMembership,
  requireTimelineRoleForUser,
} from "@/lib/auth/timeline-access";
import type {
  SyncPushMutationResult,
  SyncServerEntryPayload,
} from "@/lib/sync/sync-types";
import {
  syncAttachmentDeletePayloadSchema,
  syncAttachmentPayloadSchema,
  syncEntryDeletePayloadSchema,
  syncEntryPayloadSchema,
  type SyncPushMutationInput,
} from "@/lib/validation/sync";
import {
  isValidConfiguredCloudinaryUrl,
  isValidMemoraAttachmentPublicId,
} from "@/lib/cloudinary/config";
import {
  cleanupCloudinaryAssets,
  type AttachmentCleanupCandidate,
} from "@/lib/cloudinary/cleanup-service";

export interface SyncActor {
  id: string;
  personalTimelineId: string;
}

type DbExecutor = Parameters<Parameters<MemoraPgDatabase["transaction"]>[0]>[0];

async function syncUserTagsForEntry(
  tx: DbExecutor,
  userId: string,
  entryId: string,
  tagNames: string[] | undefined,
  now: Date
): Promise<void> {
  if (tagNames === undefined) return;

  const uniqueNames = Array.from(new Set(tagNames));

  // Clear existing associations owned by this user on this entry
  const existingLinks = await tx
    .select({ tagId: entryTags.tagId })
    .from(entryTags)
    .innerJoin(
      tags,
      and(eq(tags.id, entryTags.tagId), eq(tags.userId, userId))
    )
    .where(eq(entryTags.entryId, entryId));

  if (existingLinks.length > 0) {
    await tx.delete(entryTags).where(
      and(
        eq(entryTags.entryId, entryId),
        inArray(
          entryTags.tagId,
          existingLinks.map((l) => l.tagId)
        )
      )
    );
  }

  if (uniqueNames.length === 0) return;

  const resolvedTagIds: string[] = [];
  for (const name of uniqueNames) {
    const inserted = await tx
      .insert(tags)
      .values({ userId, name, createdAt: now, updatedAt: now })
      .onConflictDoNothing()
      .returning({ id: tags.id });

    if (inserted[0]) {
      resolvedTagIds.push(inserted[0].id);
      continue;
    }

    const [existing] = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.userId, userId), sql`lower(${tags.name}) = ${name}`))
      .limit(1);

    if (existing) {
      resolvedTagIds.push(existing.id);
    }
  }

  if (resolvedTagIds.length > 0) {
    await tx
      .insert(entryTags)
      .values(
        resolvedTagIds.map((tagId) => ({
          entryId,
          tagId,
          createdAt: now,
        }))
      )
      .onConflictDoNothing();
  }
}

async function loadServerEntrySnapshot(
  tx: DbExecutor,
  entryId: string,
  userId: string
): Promise<SyncServerEntryPayload | undefined> {
  const rows = await tx
    .select({
      entry: entries,
      timeline: timelines,
      authorDisplayName: users.displayName,
      authorEmail: users.email,
    })
    .from(entries)
    .innerJoin(timelines, eq(timelines.id, entries.timelineId))
    .leftJoin(users, eq(users.id, entries.authorId))
    .where(eq(entries.id, entryId))
    .limit(1);

  const match = rows[0];
  if (!match) return undefined;

  const userTagRows = await tx
    .select({ name: tags.name })
    .from(entryTags)
    .innerJoin(
      tags,
      and(eq(tags.id, entryTags.tagId), eq(tags.userId, userId))
    )
    .where(eq(entryTags.entryId, entryId));

  return {
    id: match.entry.id,
    timelineId: match.entry.timelineId,
    authorId: match.entry.authorId,
    authorName:
      match.authorDisplayName?.trim() || match.authorEmail?.trim() || null,
    title: match.entry.title,
    bodyMarkdown: match.entry.bodyMarkdown,
    entryDate: match.entry.entryDate,
    locationName: match.entry.locationName,
    latitude:
      match.entry.latitude !== null ? Number(match.entry.latitude) : null,
    longitude:
      match.entry.longitude !== null ? Number(match.entry.longitude) : null,
    tags: userTagRows.map((t) => t.name),
    version: match.entry.version,
    createdAt: match.entry.createdAt.toISOString(),
    updatedAt: match.entry.updatedAt.toISOString(),
    deletedAt: match.entry.deletedAt
      ? match.entry.deletedAt.toISOString()
      : null,
    isPersonal: match.timeline.isPersonal,
    timelineTitle: match.timeline.title,
  };
}

async function recordReceipt(
  tx: DbExecutor,
  actorId: string,
  mutation: SyncPushMutationInput,
  result: SyncPushMutationResult
): Promise<void> {
  await tx
    .insert(syncMutationReceipts)
    .values({
      mutationId: mutation.id,
      userId: actorId,
      entityType: mutation.entityType,
      entityId: mutation.entityId,
      operation: mutation.operation,
      outcome: result.status,
      serverVersion: result.serverVersion ?? null,
      responsePayload: result,
    })
    .onConflictDoNothing();
}

async function processSingleMutation(
  actor: SyncActor,
  mutation: SyncPushMutationInput,
  database: MemoraPgDatabase
): Promise<SyncPushMutationResult> {
  const cleanupCandidates: AttachmentCleanupCandidate[] = [];

  try {
    const result = await database.transaction<SyncPushMutationResult>(
      async (tx) => {
      // 1. Idempotency check: if this mutation ID was already processed, return its cached result
      const [existingReceipt] = await tx
        .select()
        .from(syncMutationReceipts)
        .where(eq(syncMutationReceipts.mutationId, mutation.id))
        .limit(1);

      if (existingReceipt) {
        if (existingReceipt.userId !== actor.id) {
          return {
            mutationId: mutation.id,
            entityType: mutation.entityType,
            entityId: mutation.entityId,
            operation: mutation.operation,
            status: "rejected",
            error: {
              code: "FORBIDDEN",
              message: "Mutation identifier is not accessible to this account.",
              retryable: false,
            },
          };
        }

        const cached = existingReceipt.responsePayload as SyncPushMutationResult;
        return {
          ...cached,
          status:
            cached.status === "applied" ? "already_applied" : cached.status,
        };
      }

      const now = new Date();
      const txDb = tx as unknown as MemoraPgDatabase;

      // 2. Entry mutations
      if (mutation.entityType === "entry") {
        if (mutation.operation === "create") {
          const payload = syncEntryPayloadSchema.parse(mutation.payload);
          const targetTimelineId =
            payload.timelineId ?? actor.personalTimelineId;

          await requireTimelineRoleForUser(
            targetTimelineId,
            ["owner", "contributor"],
            actor.id,
            txDb
          );

          const [existingEntry] = await tx
            .select()
            .from(entries)
            .where(eq(entries.id, mutation.entityId))
            .limit(1);

          if (existingEntry) {
            const memberCtx = await getTimelineMembership(
              existingEntry.timelineId,
              actor.id,
              txDb
            );
            if (!memberCtx) {
              return {
                mutationId: mutation.id,
                entityType: "entry",
                entityId: mutation.entityId,
                operation: "create",
                status: "rejected",
                error: {
                  code: "FORBIDDEN",
                  message: "Entry ID belongs to an inaccessible timeline.",
                  retryable: false,
                },
              };
            }

            const conflictEntry = await loadServerEntrySnapshot(
              tx,
              existingEntry.id,
              actor.id
            );
            const conflictResult: SyncPushMutationResult = {
              mutationId: mutation.id,
              entityType: "entry",
              entityId: mutation.entityId,
              operation: "create",
              status: "conflict",
              serverVersion: existingEntry.version,
              updatedAt: existingEntry.updatedAt.toISOString(),
              timelineId: existingEntry.timelineId,
              conflictEntry,
            };
            await recordReceipt(tx, actor.id, mutation, conflictResult);
            return conflictResult;
          }

          const [created] = await tx
            .insert(entries)
            .values({
              id: mutation.entityId,
              timelineId: targetTimelineId,
              authorId: actor.id,
              title: payload.title,
              bodyMarkdown: payload.bodyMarkdown,
              entryDate: payload.entryDate,
              locationName: payload.locationName ?? null,
              latitude:
                payload.latitude !== undefined && payload.latitude !== null
                  ? payload.latitude.toFixed(6)
                  : null,
              longitude:
                payload.longitude !== undefined && payload.longitude !== null
                  ? payload.longitude.toFixed(6)
                  : null,
              version: 1,
              createdAt: now,
              updatedAt: now,
            })
            .returning();

          await syncUserTagsForEntry(tx, actor.id, created.id, payload.tags, now);

          await tx.insert(syncChanges).values({
            timelineId: created.timelineId,
            entityType: "entry",
            entityId: created.id,
            operation: "create",
            entityVersion: created.version,
            changedAt: now,
          });

          const appliedResult: SyncPushMutationResult = {
            mutationId: mutation.id,
            entityType: "entry",
            entityId: created.id,
            operation: "create",
            status: "applied",
            serverVersion: created.version,
            updatedAt: created.updatedAt.toISOString(),
            timelineId: created.timelineId,
          };
          await recordReceipt(tx, actor.id, mutation, appliedResult);
          return appliedResult;
        }

        // Update or Delete existing entry
        const [existingEntry] = await tx
          .select()
          .from(entries)
          .where(eq(entries.id, mutation.entityId))
          .limit(1);

        if (!existingEntry) {
          return {
            mutationId: mutation.id,
            entityType: "entry",
            entityId: mutation.entityId,
            operation: mutation.operation,
            status: "rejected",
            error: {
              code: "NOT_FOUND",
              message: "Target entry does not exist in cloud storage.",
              retryable: false,
            },
          };
        }

        const membershipCtx = await getTimelineMembership(
          existingEntry.timelineId,
          actor.id,
          txDb
        );
        if (!membershipCtx) {
          return {
            mutationId: mutation.id,
            entityType: "entry",
            entityId: mutation.entityId,
            operation: mutation.operation,
            status: "rejected",
            error: {
              code: "NOT_FOUND",
              message: "Timeline not found.",
              retryable: false,
            },
          };
        }

        const canMutate =
          membershipCtx.membership.role === "owner" ||
          (membershipCtx.membership.role === "contributor" &&
            existingEntry.authorId === actor.id);

        if (!canMutate) {
          return {
            mutationId: mutation.id,
            entityType: "entry",
            entityId: mutation.entityId,
            operation: mutation.operation,
            status: "rejected",
            error: {
              code: "FORBIDDEN",
              message: "You do not have permission to modify this entry.",
              retryable: false,
            },
          };
        }

        if (mutation.operation === "update") {
          const payload = syncEntryPayloadSchema.parse(mutation.payload);

          // If the update moves an entry between timelines, verify permission on destination
          // and restrict cross-timeline moves to the entry author or destination owner.
          const destinationTimelineId =
            payload.timelineId === undefined
              ? existingEntry.timelineId
              : (payload.timelineId ?? actor.personalTimelineId);

          if (destinationTimelineId !== existingEntry.timelineId) {
            await requireTimelineRoleForUser(
              destinationTimelineId,
              ["owner", "contributor"],
              actor.id,
              txDb
            );
          }

          // Conflict if server version diverged from client's base_version.
          // Note: Cloud deletions also increment `version`, so a stale local edit
          // against a deleted cloud entry triggers a conflict. When a user explicitly
          // resolves a delete-vs-edit conflict by keeping/merging local content,
          // the client sends `baseVersion === existingEntry.version` and restores `deletedAt: null`.
          if (
            mutation.baseVersion === null ||
            mutation.baseVersion !== existingEntry.version
          ) {
            const conflictEntry = await loadServerEntrySnapshot(
              tx,
              existingEntry.id,
              actor.id
            );
            const conflictResult: SyncPushMutationResult = {
              mutationId: mutation.id,
              entityType: "entry",
              entityId: existingEntry.id,
              operation: "update",
              status: "conflict",
              serverVersion: existingEntry.version,
              updatedAt: existingEntry.updatedAt.toISOString(),
              timelineId: existingEntry.timelineId,
              conflictEntry,
            };
            await recordReceipt(tx, actor.id, mutation, conflictResult);
            return conflictResult;
          }

          const nextVersion = existingEntry.version + 1;
          const [updated] = await tx
            .update(entries)
            .set({
              timelineId: destinationTimelineId,
              title: payload.title,
              bodyMarkdown: payload.bodyMarkdown,
              entryDate: payload.entryDate,
              locationName: payload.locationName ?? null,
              latitude:
                payload.latitude !== undefined && payload.latitude !== null
                  ? payload.latitude.toFixed(6)
                  : null,
              longitude:
                payload.longitude !== undefined && payload.longitude !== null
                  ? payload.longitude.toFixed(6)
                  : null,
              deletedAt: null,
              version: nextVersion,
              updatedAt: now,
            })
            .where(eq(entries.id, existingEntry.id))
            .returning();

          await syncUserTagsForEntry(tx, actor.id, updated.id, payload.tags, now);

          await tx.insert(syncChanges).values({
            timelineId: updated.timelineId,
            entityType: "entry",
            entityId: updated.id,
            operation: "update",
            entityVersion: updated.version,
            changedAt: now,
          });

          const appliedResult: SyncPushMutationResult = {
            mutationId: mutation.id,
            entityType: "entry",
            entityId: updated.id,
            operation: "update",
            status: "applied",
            serverVersion: updated.version,
            updatedAt: updated.updatedAt.toISOString(),
            timelineId: updated.timelineId,
          };
          await recordReceipt(tx, actor.id, mutation, appliedResult);
          return appliedResult;
        }

        // Delete operation (soft-delete tombstone)
        syncEntryDeletePayloadSchema.parse(mutation.payload);

        if (existingEntry.deletedAt !== null) {
          const alreadyDeletedResult: SyncPushMutationResult = {
            mutationId: mutation.id,
            entityType: "entry",
            entityId: existingEntry.id,
            operation: "delete",
            status: "applied",
            serverVersion: existingEntry.version,
            updatedAt: existingEntry.updatedAt.toISOString(),
            timelineId: existingEntry.timelineId,
          };
          await recordReceipt(tx, actor.id, mutation, alreadyDeletedResult);
          return alreadyDeletedResult;
        }

        if (
          mutation.baseVersion !== null &&
          mutation.baseVersion !== existingEntry.version
        ) {
          const conflictEntry = await loadServerEntrySnapshot(
            tx,
            existingEntry.id,
            actor.id
          );
          const conflictResult: SyncPushMutationResult = {
            mutationId: mutation.id,
            entityType: "entry",
            entityId: existingEntry.id,
            operation: "delete",
            status: "conflict",
            serverVersion: existingEntry.version,
            updatedAt: existingEntry.updatedAt.toISOString(),
            timelineId: existingEntry.timelineId,
            conflictEntry,
          };
          await recordReceipt(tx, actor.id, mutation, conflictResult);
          return conflictResult;
        }

        const nextVersion = existingEntry.version + 1;
        const [deleted] = await tx
          .update(entries)
          .set({
            deletedAt: now,
            updatedAt: now,
            version: nextVersion,
          })
          .where(eq(entries.id, existingEntry.id))
          .returning();

        const tombstonedAttachments = await tx
          .update(entryAttachments)
          .set({ deletedAt: now, updatedAt: now })
          .where(
            and(
              eq(entryAttachments.entryId, existingEntry.id),
              isNull(entryAttachments.deletedAt)
            )
          )
          .returning({
            id: entryAttachments.id,
            cloudinaryPublicId: entryAttachments.cloudinaryPublicId,
            cloudinaryDeletedAt: entryAttachments.cloudinaryDeletedAt,
          });

        for (const att of tombstonedAttachments) {
          if (att.cloudinaryPublicId && !att.cloudinaryDeletedAt) {
            cleanupCandidates.push({
              attachmentId: att.id,
              cloudinaryPublicId: att.cloudinaryPublicId,
            });
          }
        }

        await tx.insert(syncChanges).values({
          timelineId: deleted.timelineId,
          entityType: "entry",
          entityId: deleted.id,
          operation: "delete",
          entityVersion: deleted.version,
          changedAt: now,
        });

        const deleteResult: SyncPushMutationResult = {
          mutationId: mutation.id,
          entityType: "entry",
          entityId: deleted.id,
          operation: "delete",
          status: "applied",
          serverVersion: deleted.version,
          updatedAt: deleted.updatedAt.toISOString(),
          timelineId: deleted.timelineId,
        };
        await recordReceipt(tx, actor.id, mutation, deleteResult);
        return deleteResult;
      }

      // 3. Attachment metadata mutations (no binaries in PostgreSQL)
      if (mutation.operation === "delete") {
        const payload = syncAttachmentDeletePayloadSchema.parse(
          mutation.payload
        );
        const [parentEntry] = await tx
          .select()
          .from(entries)
          .where(eq(entries.id, payload.entryId))
          .limit(1);

        if (!parentEntry) {
          return {
            mutationId: mutation.id,
            entityType: "attachment",
            entityId: mutation.entityId,
            operation: "delete",
            status: "rejected",
            error: {
              code: "NOT_FOUND",
              message: "Parent entry not found for attachment.",
              retryable: false,
            },
          };
        }

        const memberCtx = await getTimelineMembership(
          parentEntry.timelineId,
          actor.id,
          txDb
        );
        const canMutate =
          memberCtx &&
          (memberCtx.membership.role === "owner" ||
            (memberCtx.membership.role === "contributor" &&
              parentEntry.authorId === actor.id));

        if (!canMutate) {
          return {
            mutationId: mutation.id,
            entityType: "attachment",
            entityId: mutation.entityId,
            operation: "delete",
            status: "rejected",
            error: {
              code: "FORBIDDEN",
              message: "You do not have permission to modify attachments.",
              retryable: false,
            },
          };
        }

        const [tombstoned] = await tx
          .update(entryAttachments)
          .set({ deletedAt: now, updatedAt: now })
          .where(eq(entryAttachments.id, mutation.entityId))
          .returning({
            id: entryAttachments.id,
            cloudinaryPublicId: entryAttachments.cloudinaryPublicId,
            cloudinaryDeletedAt: entryAttachments.cloudinaryDeletedAt,
          });

        if (tombstoned?.cloudinaryPublicId && !tombstoned.cloudinaryDeletedAt) {
          cleanupCandidates.push({
            attachmentId: tombstoned.id,
            cloudinaryPublicId: tombstoned.cloudinaryPublicId,
          });
        }

        await tx.insert(syncChanges).values({
          timelineId: parentEntry.timelineId,
          entityType: "attachment",
          entityId: mutation.entityId,
          operation: "delete",
          entityVersion: 1,
          changedAt: now,
        });

        const result: SyncPushMutationResult = {
          mutationId: mutation.id,
          entityType: "attachment",
          entityId: mutation.entityId,
          operation: "delete",
          status: "applied",
          updatedAt: now.toISOString(),
          timelineId: parentEntry.timelineId,
        };
        await recordReceipt(tx, actor.id, mutation, result);
        return result;
      }

      // Attachment create / update metadata
      const attPayload = syncAttachmentPayloadSchema.parse(mutation.payload);
      const [parentEntry] = await tx
        .select()
        .from(entries)
        .where(
          and(eq(entries.id, attPayload.entryId), isNull(entries.deletedAt))
        )
        .limit(1);

      if (!parentEntry) {
        return {
          mutationId: mutation.id,
          entityType: "attachment",
          entityId: mutation.entityId,
          operation: mutation.operation,
          status: "rejected",
          error: {
            code: "NOT_FOUND",
            message: "Parent entry must be synced before attachment metadata.",
            retryable: true,
          },
        };
      }

      const memberCtx = await getTimelineMembership(
        parentEntry.timelineId,
        actor.id,
        txDb
      );
      const canMutate =
        memberCtx &&
        (memberCtx.membership.role === "owner" ||
          (memberCtx.membership.role === "contributor" &&
            parentEntry.authorId === actor.id));

      if (!canMutate) {
        return {
          mutationId: mutation.id,
          entityType: "attachment",
          entityId: mutation.entityId,
          operation: mutation.operation,
          status: "rejected",
          error: {
            code: "FORBIDDEN",
            message: "You do not have permission to modify attachments.",
            retryable: false,
          },
        };
      }

      // Security check: validate client-supplied Cloudinary public ID and secure URL
      if (
        attPayload.cloudinaryPublicId &&
        !isValidMemoraAttachmentPublicId(
          attPayload.cloudinaryPublicId,
          attPayload.entryId,
          mutation.entityId
        )
      ) {
        return {
          mutationId: mutation.id,
          entityType: "attachment",
          entityId: mutation.entityId,
          operation: mutation.operation,
          status: "rejected",
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid Cloudinary public ID for this attachment.",
            retryable: false,
          },
        };
      }

      if (
        attPayload.cloudinarySecureUrl &&
        !isValidConfiguredCloudinaryUrl(attPayload.cloudinarySecureUrl)
      ) {
        return {
          mutationId: mutation.id,
          entityType: "attachment",
          entityId: mutation.entityId,
          operation: mutation.operation,
          status: "rejected",
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid Cloudinary secure URL.",
            retryable: false,
          },
        };
      }

      await tx
        .insert(entryAttachments)
        .values({
          id: mutation.entityId,
          entryId: attPayload.entryId,
          cloudinaryPublicId: attPayload.cloudinaryPublicId ?? null,
          cloudinarySecureUrl: attPayload.cloudinarySecureUrl ?? null,
          mimeType: attPayload.mimeType,
          width: attPayload.width,
          height: attPayload.height,
          fileSizeBytes: attPayload.fileSizeBytes,
          sortOrder: attPayload.sortOrder,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        })
        .onConflictDoUpdate({
          target: entryAttachments.id,
          set: {
            cloudinaryPublicId:
              attPayload.cloudinaryPublicId !== undefined &&
              attPayload.cloudinaryPublicId !== null
                ? attPayload.cloudinaryPublicId
                : sql`${entryAttachments.cloudinaryPublicId}`,
            cloudinarySecureUrl:
              attPayload.cloudinarySecureUrl !== undefined &&
              attPayload.cloudinarySecureUrl !== null
                ? attPayload.cloudinarySecureUrl
                : sql`${entryAttachments.cloudinarySecureUrl}`,
            mimeType: attPayload.mimeType,
            width: attPayload.width,
            height: attPayload.height,
            fileSizeBytes: attPayload.fileSizeBytes,
            sortOrder: attPayload.sortOrder,
            updatedAt: now,
          },
        });

      await tx.insert(syncChanges).values({
        timelineId: parentEntry.timelineId,
        entityType: "attachment",
        entityId: mutation.entityId,
        operation: mutation.operation,
        entityVersion: 1,
        changedAt: now,
      });

      const attResult: SyncPushMutationResult = {
        mutationId: mutation.id,
        entityType: "attachment",
        entityId: mutation.entityId,
        operation: mutation.operation,
        status: "applied",
        updatedAt: now.toISOString(),
        timelineId: parentEntry.timelineId,
      };
      await recordReceipt(tx, actor.id, mutation, attResult);
      return attResult;
    });

    // Server-side Cloudinary asset deletion runs AFTER DB tombstones commit so
    // transient Cloudinary outages never roll back or lose database tombstones.
    if (cleanupCandidates.length > 0) {
      await cleanupCloudinaryAssets(cleanupCandidates, database);
    }

    return result;
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return {
        mutationId: mutation.id,
        entityType: mutation.entityType,
        entityId: mutation.entityId,
        operation: mutation.operation,
        status: "rejected",
        error: {
          code: error.code,
          message: error.message,
          retryable: false,
        },
      };
    }

    return {
      mutationId: mutation.id,
      entityType: mutation.entityType,
      entityId: mutation.entityId,
      operation: mutation.operation,
      status: "rejected",
      error: {
        code: "INTERNAL_ERROR",
        message: "Temporary server error while applying mutation.",
        retryable: true,
      },
    };
  }
}

/**
 * Applies a batch of client mutations individually so partial batch failures
 * never discard already-committed mutations.
 */
export async function processSyncPushBatch(
  actor: SyncActor,
  mutations: SyncPushMutationInput[],
  database: MemoraPgDatabase = db
): Promise<{ results: SyncPushMutationResult[]; serverTime: string }> {
  const results: SyncPushMutationResult[] = [];

  for (const mutation of mutations) {
    const result = await processSingleMutation(actor, mutation, database);
    results.push(result);
  }

  return {
    results,
    serverTime: new Date().toISOString(),
  };
}
