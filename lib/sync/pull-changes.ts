import { ensureDatabaseOpen, type MemoraDatabase } from "@/lib/db/database";
import { createConflictFromPullInTx } from "@/lib/sync/conflict-resolver";
import { isRetryableHttpStatus, parseRetryAfterMs } from "@/lib/sync/retry-policy";
import type {
  SyncPullResponse,
  SyncServerAttachmentPayload,
  SyncServerEntryPayload,
} from "@/lib/sync/sync-types";
import type {
  LocalEntryAttachment,
  LocalJournalEntry,
} from "@/lib/types/journal";
import { markdownToTiptapJson } from "@/lib/utils/markdown";
import { ensureTagsExistInTx } from "@/lib/tags/tag-repository";

export const SYNC_CURSOR_KEY = "sync_cursor";
export const PERSONAL_TIMELINE_ID_KEY = "personal_timeline_id";
export const CURRENT_USER_ID_KEY = "current_user_id";
export const SYNC_PULL_PAGE_LIMIT = 50;
export const SYNC_PULL_MAX_PAGES = 20;

export interface PullChangesResult {
  pagesFetched: number;
  entriesApplied: number;
  attachmentsApplied: number;
  conflictsDetected: number;
  cursor: number;
  authRequired: boolean;
  networkError: boolean;
  errorMessage: string | null;
  retryAfterMs: number | null;
}

export async function getStoredSyncCursor(
  db?: MemoraDatabase
): Promise<number> {
  const database = db ?? (await ensureDatabaseOpen());
  const record = await database.sync_state.get(SYNC_CURSOR_KEY);
  if (!record || typeof record.value !== "number" || !Number.isFinite(record.value)) {
    return 0;
  }
  return Math.max(0, Math.floor(record.value));
}

function mergeCloudEntryIntoLocal(
  cloudEntry: SyncServerEntryPayload,
  existing: LocalJournalEntry | undefined
): LocalJournalEntry {
  // Preserve existing Tiptap JSON if Markdown content is identical (e.g., same-device echo)
  const bodyJson =
    existing && existing.body_markdown === cloudEntry.bodyMarkdown
      ? existing.body_json
      : markdownToTiptapJson(cloudEntry.bodyMarkdown);

  return {
    id: cloudEntry.id,
    title: cloudEntry.title,
    body_markdown: cloudEntry.bodyMarkdown,
    body_json: bodyJson,
    entry_date: cloudEntry.entryDate,
    created_at: existing?.created_at ?? cloudEntry.createdAt,
    updated_at: cloudEntry.updatedAt,
    location_name: cloudEntry.locationName,
    latitude: cloudEntry.latitude,
    longitude: cloudEntry.longitude,
    version: cloudEntry.version,
    server_version: cloudEntry.version,
    deleted_at: cloudEntry.deletedAt,
    sync_state: "synced",
    tags: cloudEntry.tags ?? [],
    visibility: cloudEntry.isPersonal ? "private" : "shared",
    timeline_id: cloudEntry.isPersonal ? null : cloudEntry.timelineId,
    timeline_name: cloudEntry.isPersonal ? null : cloudEntry.timelineTitle,
    author_id: cloudEntry.authorId,
    author_name: cloudEntry.authorName ?? existing?.author_name ?? null,
  };
}

function mergeCloudAttachmentIntoLocal(
  cloudAttachment: SyncServerAttachmentPayload,
  existing: LocalEntryAttachment | undefined
): LocalEntryAttachment {
  if (existing) {
    const resolvedUrl =
      cloudAttachment.cloudinarySecureUrl ?? existing.cloudinary_url ?? null;
    const resolvedPublicId =
      cloudAttachment.cloudinaryPublicId ??
      existing.cloudinary_public_id ??
      null;
    return {
      ...existing,
      cloudinary_public_id: resolvedPublicId,
      cloudinary_url: resolvedUrl,
      mime_type: cloudAttachment.mimeType || existing.mime_type,
      width: cloudAttachment.width || existing.width,
      height: cloudAttachment.height || existing.height,
      file_size_bytes: cloudAttachment.fileSizeBytes || existing.file_size_bytes,
      sort_order: cloudAttachment.sortOrder,
      deleted_at: cloudAttachment.deletedAt,
      upload_state: resolvedUrl
        ? "uploaded"
        : (existing.upload_state ?? "pending_upload"),
      upload_error: resolvedUrl ? null : (existing.upload_error ?? null),
      server_synced: true,
    };
  }

  return {
    id: cloudAttachment.id,
    entry_id: cloudAttachment.entryId,
    // Metadata-only placeholder until Phase 7 Cloudinary binary sync
    local_blob: new Blob([], {
      type: cloudAttachment.mimeType || "image/webp",
    }),
    local_thumb_data_url: "",
    mime_type: cloudAttachment.mimeType || "image/webp",
    width: cloudAttachment.width,
    height: cloudAttachment.height,
    file_size_bytes: cloudAttachment.fileSizeBytes,
    sort_order: cloudAttachment.sortOrder,
    created_at: cloudAttachment.createdAt,
    deleted_at: cloudAttachment.deletedAt,
    cloudinary_public_id: cloudAttachment.cloudinaryPublicId,
    cloudinary_url: cloudAttachment.cloudinarySecureUrl,
    upload_state: cloudAttachment.cloudinarySecureUrl
      ? "uploaded"
      : "local_only",
    server_synced: true,
  };
}

/**
 * Pulls incremental cloud changes from `GET /api/v1/sync/pull` and applies each page
 * together with the updated monotonic cursor inside one atomic Dexie transaction.
 *
 * Strictly never enqueues outgoing local mutations (zero sync loops) and never
 * overwrites unsynced local edits (creates conflict records instead).
 */
export async function pullCloudChanges(options?: {
  db?: MemoraDatabase;
  pageLimit?: number;
  maxPages?: number;
  fetchImpl?: typeof fetch;
  /** Optional single-timeline bootstrap pull (cursor=0, does not overwrite global sync_cursor) */
  bootstrapTimelineId?: string;
}): Promise<PullChangesResult> {
  const db = options?.db ?? (await ensureDatabaseOpen());
  const pageLimit = options?.pageLimit ?? SYNC_PULL_PAGE_LIMIT;
  const maxPages = options?.maxPages ?? SYNC_PULL_MAX_PAGES;
  const fetchFn = options?.fetchImpl ?? fetch;
  const isTimelineBootstrap = Boolean(options?.bootstrapTimelineId);

  let cursor = isTimelineBootstrap ? 0 : await getStoredSyncCursor(db);
  let pagesFetched = 0;
  let entriesApplied = 0;
  let attachmentsApplied = 0;
  let conflictsDetected = 0;
  const newlyJoinedSharedTimelineIds = new Set<string>();

  while (pagesFetched < maxPages) {
    let response: Response;
    try {
      const timelineQuery = options?.bootstrapTimelineId
        ? `&timelineId=${encodeURIComponent(options.bootstrapTimelineId)}`
        : "";
      const url = `/api/v1/sync/pull?cursor=${encodeURIComponent(
        String(cursor)
      )}&limit=${encodeURIComponent(String(pageLimit))}${timelineQuery}`;
      response = await fetchFn(url, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
    } catch {
      return {
        pagesFetched,
        entriesApplied,
        attachmentsApplied,
        conflictsDetected,
        cursor,
        authRequired: false,
        networkError: true,
        errorMessage: "Unable to reach sync server to pull cloud updates.",
        retryAfterMs: null,
      };
    }

    if (response.status === 401) {
      return {
        pagesFetched,
        entriesApplied,
        attachmentsApplied,
        conflictsDetected,
        cursor,
        authRequired: true,
        networkError: false,
        errorMessage: "Authentication required to sync.",
        retryAfterMs: null,
      };
    }

    if (!response.ok) {
      const retryable = isRetryableHttpStatus(response.status);
      const retryAfterMs = parseRetryAfterMs(response.headers.get("Retry-After"));
      let errorMessage = `Sync pull failed (HTTP ${response.status}).`;
      try {
        const body = (await response.json()) as { error?: { message?: string } };
        if (body?.error?.message) {
          errorMessage = body.error.message;
        }
      } catch {
        // Ignore unparseable body
      }

      return {
        pagesFetched,
        entriesApplied,
        attachmentsApplied,
        conflictsDetected,
        cursor,
        authRequired: false,
        networkError: retryable,
        errorMessage,
        retryAfterMs,
      };
    }

    let page: SyncPullResponse;
    try {
      page = (await response.json()) as SyncPullResponse;
    } catch {
      return {
        pagesFetched,
        entriesApplied,
        attachmentsApplied,
        conflictsDetected,
        cursor,
        authRequired: false,
        networkError: true,
        errorMessage: "Invalid response received from sync pull.",
        retryAfterMs: null,
      };
    }

    const nowIso = new Date().toISOString();
    let pageEntriesApplied = 0;
    let pageAttachmentsApplied = 0;
    let pageConflicts = 0;

    await db.transaction(
      "rw",
      [
        db.entries,
        db.attachments,
        db.sync_mutations,
        db.sync_conflicts,
        db.sync_state,
        db.tags,
        db.timelines,
      ],
      async () => {
        for (const cloudEntry of page.entries ?? []) {
          const existingLocal = await db.entries.get(cloudEntry.id);
          const entryMutations = await db.sync_mutations
            .where("[entity_type+entity_id]")
            .equals(["entry", cloudEntry.id])
            .toArray();
          const activeMutations = entryMutations.filter(
            (m) =>
              m.status === "pending" ||
              m.status === "processing" ||
              m.status === "failed" ||
              m.status === "conflict"
          );

          if (existingLocal && activeMutations.length > 0) {
            // If pull is merely echoing a version we already knew locally, ignore safely
            if (
              existingLocal.server_version !== null &&
              existingLocal.server_version !== undefined &&
              cloudEntry.version <= existingLocal.server_version
            ) {
              continue;
            }

            // Genuine divergence: preserve local unsynced edits and record conflict
            await createConflictFromPullInTx(db, {
              localEntry: existingLocal,
              cloudEntry,
              activeMutations,
            });
            pageConflicts += 1;
            continue;
          }

          // Skip older stale updates if local is already at a newer acknowledged version
          if (
            existingLocal &&
            existingLocal.server_version !== null &&
            existingLocal.server_version !== undefined &&
            cloudEntry.version < existingLocal.server_version
          ) {
            continue;
          }

          const mergedEntry = mergeCloudEntryIntoLocal(
            cloudEntry,
            existingLocal
          );
          if (mergedEntry.deleted_at === null && mergedEntry.tags?.length) {
            await ensureTagsExistInTx(db.tags, mergedEntry.tags);
          }
          await db.entries.put(mergedEntry);

          if (cloudEntry.deletedAt !== null) {
            // Mark local attachments for tombstoned entry as deleted as well
            const relatedAttachments = await db.attachments
              .where("entry_id")
              .equals(cloudEntry.id)
              .toArray();
            for (const att of relatedAttachments) {
              if (att.deleted_at === null) {
                await db.attachments.update(att.id, {
                  deleted_at: cloudEntry.deletedAt,
                  server_synced: true,
                });
              }
            }
          }

          pageEntriesApplied += 1;
        }

        for (const cloudAttachment of page.attachments ?? []) {
          const attMutations = await db.sync_mutations
            .where("[entity_type+entity_id]")
            .equals(["attachment", cloudAttachment.id])
            .toArray();
          const hasActiveMutation = attMutations.some(
            (m) =>
              m.status === "pending" ||
              m.status === "processing" ||
              m.status === "failed"
          );
          if (hasActiveMutation) {
            continue;
          }

          const existingAtt = await db.attachments.get(cloudAttachment.id);
          if (!existingAtt && cloudAttachment.deletedAt !== null) {
            // Never existed locally and already deleted in cloud
            continue;
          }

          const mergedAtt = mergeCloudAttachmentIntoLocal(
            cloudAttachment,
            existingAtt
          );
          await db.attachments.put(mergedAtt);
          pageAttachmentsApplied += 1;
        }

        const nextCursor =
          typeof page.nextCursor === "number" && Number.isFinite(page.nextCursor)
            ? Math.max(cursor, Math.floor(page.nextCursor))
            : cursor;

        if (!isTimelineBootstrap) {
          await db.sync_state.put({
            key: SYNC_CURSOR_KEY,
            value: nextCursor,
            updated_at: nowIso,
          });
        }

        if (page.personalTimelineId) {
          await db.sync_state.put({
            key: PERSONAL_TIMELINE_ID_KEY,
            value: page.personalTimelineId,
            updated_at: nowIso,
          });
        }

        if (page.currentUserId) {
          await db.sync_state.put({
            key: CURRENT_USER_ID_KEY,
            value: page.currentUserId,
            updated_at: nowIso,
          });
        }

        // Reconcile cached timelines, detect newly joined shared timelines, and handle revoked access
        if (!isTimelineBootstrap && Array.isArray(page.timelines)) {
          const existingLocalTimelines = await db.timelines.toArray();
          const existingById = new Map(
            existingLocalTimelines.map((tl) => [tl.id, tl])
          );
          const serverTimelineIds = new Set<string>();

          for (const serverTl of page.timelines) {
            serverTimelineIds.add(serverTl.id);
            const prev = existingById.get(serverTl.id);
            if (!serverTl.isPersonal && cursor > 0) {
              if (!prev) {
                newlyJoinedSharedTimelineIds.add(serverTl.id);
              } else {
                const cachedSharedEntries = await db.entries
                  .where("timeline_id")
                  .equals(serverTl.id)
                  .toArray();
                const needsAuthorBackfill = cachedSharedEntries.some(
                  (entry) =>
                    entry.deleted_at === null &&
                    entry.server_version !== null &&
                    !entry.author_name
                );
                if (needsAuthorBackfill) {
                  newlyJoinedSharedTimelineIds.add(serverTl.id);
                }
              }
            }

            await db.timelines.put({
              id: serverTl.id,
              owner_id: serverTl.ownerId,
              title: serverTl.title,
              description: serverTl.description ?? null,
              is_personal: serverTl.isPersonal,
              role: serverTl.role,
              member_count: prev?.member_count ?? 1,
              entry_count: prev?.entry_count ?? 0,
              access_revoked: false,
              updated_at: serverTl.updatedAt,
              synced_at: nowIso,
            });
          }

          // Any previously synced shared timeline absent from server response has revoked access
          for (const localTl of existingLocalTimelines) {
            if (localTl.is_personal || serverTimelineIds.has(localTl.id)) {
              continue;
            }
            if (!localTl.access_revoked) {
              await db.timelines.update(localTl.id, {
                access_revoked: true,
                synced_at: nowIso,
              });
            }

            // Block pending local mutations for the revoked timeline while preserving local entries
            const revokedEntries = await db.entries
              .where("timeline_id")
              .equals(localTl.id)
              .toArray();
            const revokedEntryIds = new Set(revokedEntries.map((e) => e.id));

            const pendingMuts = await db.sync_mutations
              .where("status")
              .anyOf(["pending", "processing"])
              .toArray();

            for (const mut of pendingMuts) {
              const payloadTlId =
                typeof mut.payload?.timelineId === "string"
                  ? mut.payload.timelineId
                  : null;
              if (
                payloadTlId === localTl.id ||
                (mut.entity_type === "entry" && revokedEntryIds.has(mut.entity_id))
              ) {
                await db.sync_mutations.update(mut.id, {
                  status: "failed",
                  next_retry_at: null,
                  last_error:
                    "Access to this shared timeline was revoked. Local copy preserved.",
                  updated_at: nowIso,
                });
                if (mut.entity_type === "entry") {
                  await db.entries.update(mut.entity_id, {
                    sync_state: "sync_failed",
                  });
                }
              }
            }
          }
        }
      }
    );

    cursor =
      typeof page.nextCursor === "number" && Number.isFinite(page.nextCursor)
        ? Math.max(cursor, Math.floor(page.nextCursor))
        : cursor;

    pagesFetched += 1;
    entriesApplied += pageEntriesApplied;
    attachmentsApplied += pageAttachmentsApplied;
    conflictsDetected += pageConflicts;

    if (!page.hasMore) {
      break;
    }
  }

  // Bootstrap any newly joined shared timelines from cursor=0 so pre-existing shared entries arrive immediately
  if (!isTimelineBootstrap && newlyJoinedSharedTimelineIds.size > 0) {
    for (const newTimelineId of newlyJoinedSharedTimelineIds) {
      const boot = await pullCloudChanges({
        db,
        pageLimit,
        maxPages,
        fetchImpl: fetchFn,
        bootstrapTimelineId: newTimelineId,
      });
      entriesApplied += boot.entriesApplied;
      attachmentsApplied += boot.attachmentsApplied;
      conflictsDetected += boot.conflictsDetected;
    }
  }

  return {
    pagesFetched,
    entriesApplied,
    attachmentsApplied,
    conflictsDetected,
    cursor,
    authRequired: false,
    networkError: false,
    errorMessage: null,
    retryAfterMs: null,
  };
}
