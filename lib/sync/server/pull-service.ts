import "server-only";

import { and, asc, eq, gt, inArray, isNull } from "drizzle-orm";
import {
  db,
  entries,
  entryAttachments,
  entryTags,
  syncChanges,
  tags,
  timelineMembers,
  timelines,
  users,
  type MemoraPgDatabase,
} from "@/lib/db/index";
import { AuthorizationError } from "@/lib/auth/timeline-access";
import type {
  SyncPullResponse,
  SyncServerAttachmentPayload,
  SyncServerEntryPayload,
  SyncServerTimelinePayload,
} from "@/lib/sync/sync-types";
import type { SyncPullQuery } from "@/lib/validation/sync";
import type { SyncActor } from "./push-service";

/**
 * Returns all active timelines that `userId` is authorized to read, strictly
 * enforcing active membership (`deleted_at IS NULL`) and personal timeline ownership.
 */
async function getAuthorizedTimelines(
  userId: string,
  database: MemoraPgDatabase
) {
  const rows = await database
    .select({
      timeline: timelines,
      membership: timelineMembers,
    })
    .from(timelines)
    .innerJoin(
      timelineMembers,
      and(
        eq(timelineMembers.timelineId, timelines.id),
        eq(timelineMembers.userId, userId),
        isNull(timelineMembers.deletedAt)
      )
    )
    .where(isNull(timelines.deletedAt));

  return rows.filter(
    (row) =>
      !row.timeline.isPersonal ||
      (row.timeline.ownerId === userId && row.membership.role === "owner")
  );
}

/**
 * Retrieves incremental cloud changes strictly after `query.cursor` (monotonic
 * `sync_changes.seq`) across authorized timelines with stable pagination.
 */
export async function processSyncPull(
  actor: SyncActor,
  query: SyncPullQuery,
  database: MemoraPgDatabase = db
): Promise<SyncPullResponse> {
  const authorizedRows = await getAuthorizedTimelines(actor.id, database);
  const timelineMap = new Map(
    authorizedRows.map((row) => [row.timeline.id, row.timeline])
  );

  let targetTimelineIds: string[];
  if (query.timelineId) {
    if (!timelineMap.has(query.timelineId)) {
      throw new AuthorizationError(404, "Timeline not found.");
    }
    targetTimelineIds = [query.timelineId];
  } else {
    targetTimelineIds = Array.from(timelineMap.keys());
  }

  const authorizedTimelines: SyncServerTimelinePayload[] = authorizedRows.map(
    ({ timeline, membership }) => ({
      id: timeline.id,
      ownerId: timeline.ownerId,
      title: timeline.title,
      description: timeline.description ?? null,
      isPersonal: timeline.isPersonal,
      role: membership.role,
      updatedAt: timeline.updatedAt.toISOString(),
    })
  );

  if (targetTimelineIds.length === 0) {
    return {
      entries: [],
      attachments: [],
      timelines: authorizedTimelines,
      currentUserId: actor.id,
      nextCursor: query.cursor,
      hasMore: false,
      serverTime: new Date().toISOString(),
      personalTimelineId: actor.personalTimelineId,
    };
  }

  // Fetch limit + 1 monotonic change rows to determine `hasMore` accurately
  const changeRows = await database
    .select()
    .from(syncChanges)
    .where(
      and(
        inArray(syncChanges.timelineId, targetTimelineIds),
        gt(syncChanges.seq, query.cursor)
      )
    )
    .orderBy(asc(syncChanges.seq))
    .limit(query.limit + 1);

  const hasMore = changeRows.length > query.limit;
  const pageRows = hasMore ? changeRows.slice(0, query.limit) : changeRows;
  const nextCursor =
    pageRows.length > 0 ? pageRows[pageRows.length - 1].seq : query.cursor;

  const entryIdSet = new Set<string>();
  const attachmentIdSet = new Set<string>();

  for (const row of pageRows) {
    if (row.entityType === "entry") {
      entryIdSet.add(row.entityId);
    } else if (row.entityType === "attachment") {
      attachmentIdSet.add(row.entityId);
    }
  }

  // On initial device bootstrap (cursor === 0 and single/final page), also include
  // any legacy entries created directly via REST before `sync_changes` existed.
  if (query.cursor === 0 && !hasMore) {
    const existingEntryIds = await database
      .select({ id: entries.id })
      .from(entries)
      .where(inArray(entries.timelineId, targetTimelineIds));

    for (const row of existingEntryIds) {
      entryIdSet.add(row.id);
    }
  }

  const entryIds = Array.from(entryIdSet);
  const pulledEntries: SyncServerEntryPayload[] = [];
  const pulledAttachmentsMap = new Map<string, SyncServerAttachmentPayload>();

  if (entryIds.length > 0) {
    const [entryRows, userTagLinks, entryAttachmentRows] = await Promise.all([
      database
        .select({
          entry: entries,
          authorDisplayName: users.displayName,
          authorEmail: users.email,
        })
        .from(entries)
        .leftJoin(users, eq(users.id, entries.authorId))
        .where(
          and(
            inArray(entries.id, entryIds),
            inArray(entries.timelineId, targetTimelineIds)
          )
        ),
      database
        .select({
          entryId: entryTags.entryId,
          tagName: tags.name,
        })
        .from(entryTags)
        .innerJoin(
          tags,
          and(eq(tags.id, entryTags.tagId), eq(tags.userId, actor.id))
        )
        .where(inArray(entryTags.entryId, entryIds)),
      database
        .select()
        .from(entryAttachments)
        .where(inArray(entryAttachments.entryId, entryIds)),
    ]);

    const tagsByEntry = new Map<string, string[]>();
    for (const link of userTagLinks) {
      const bucket = tagsByEntry.get(link.entryId) ?? [];
      bucket.push(link.tagName);
      tagsByEntry.set(link.entryId, bucket);
    }

    for (const row of entryRows) {
      const entry = row.entry;
      const timeline = timelineMap.get(entry.timelineId);
      if (!timeline) continue;
      const authorName =
        row.authorDisplayName?.trim() || row.authorEmail?.trim() || null;
      pulledEntries.push({
        id: entry.id,
        timelineId: entry.timelineId,
        authorId: entry.authorId,
        authorName,
        title: entry.title,
        bodyMarkdown: entry.bodyMarkdown,
        entryDate: entry.entryDate,
        locationName: entry.locationName,
        latitude: entry.latitude !== null ? Number(entry.latitude) : null,
        longitude: entry.longitude !== null ? Number(entry.longitude) : null,
        tags: tagsByEntry.get(entry.id) ?? [],
        version: entry.version,
        createdAt: entry.createdAt.toISOString(),
        updatedAt: entry.updatedAt.toISOString(),
        deletedAt: entry.deletedAt ? entry.deletedAt.toISOString() : null,
        isPersonal: timeline.isPersonal,
        timelineTitle: timeline.title,
      });
    }

    for (const att of entryAttachmentRows) {
      pulledAttachmentsMap.set(att.id, {
        id: att.id,
        entryId: att.entryId,
        cloudinaryPublicId: att.cloudinaryPublicId,
        cloudinarySecureUrl: att.cloudinarySecureUrl,
        mimeType: att.mimeType,
        width: att.width,
        height: att.height,
        fileSizeBytes: att.fileSizeBytes,
        sortOrder: att.sortOrder,
        createdAt: att.createdAt.toISOString(),
        deletedAt: att.deletedAt ? att.deletedAt.toISOString() : null,
      });
    }
  }

  // Hydrate any standalone attachment changes (e.g. reorder or delete)
  const missingAttachmentIds = Array.from(attachmentIdSet).filter(
    (id) => !pulledAttachmentsMap.has(id)
  );
  if (missingAttachmentIds.length > 0) {
    const extraAttachments = await database
      .select({
        att: entryAttachments,
      })
      .from(entryAttachments)
      .innerJoin(entries, eq(entries.id, entryAttachments.entryId))
      .where(
        and(
          inArray(entryAttachments.id, missingAttachmentIds),
          inArray(entries.timelineId, targetTimelineIds)
        )
      );

    for (const { att } of extraAttachments) {
      pulledAttachmentsMap.set(att.id, {
        id: att.id,
        entryId: att.entryId,
        cloudinaryPublicId: att.cloudinaryPublicId,
        cloudinarySecureUrl: att.cloudinarySecureUrl,
        mimeType: att.mimeType,
        width: att.width,
        height: att.height,
        fileSizeBytes: att.fileSizeBytes,
        sortOrder: att.sortOrder,
        createdAt: att.createdAt.toISOString(),
        deletedAt: att.deletedAt ? att.deletedAt.toISOString() : null,
      });
    }
  }

  return {
    entries: pulledEntries,
    attachments: Array.from(pulledAttachmentsMap.values()),
    timelines: authorizedTimelines,
    currentUserId: actor.id,
    nextCursor,
    hasMore,
    serverTime: new Date().toISOString(),
    personalTimelineId: actor.personalTimelineId,
  };
}
