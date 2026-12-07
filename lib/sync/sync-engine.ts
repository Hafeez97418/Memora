import { ensureDatabaseOpen, type MemoraDatabase } from "@/lib/db/database";
import {
  countMutationsByStatus,
  recoverStaleProcessingMutations,
} from "@/lib/sync/mutation-queue";
import { pullCloudChanges } from "@/lib/sync/pull-changes";
import { pushPendingMutationsBatch } from "@/lib/sync/push-mutations";
import { withSyncLock, type SyncLockMode } from "@/lib/sync/sync-lock";
import {
  recoverStaleUploadingAttachments,
  uploadPendingAttachmentsBatch,
} from "@/lib/cloudinary/direct-upload";

export const LAST_SYNCED_AT_KEY = "last_synced_at";
export const LAST_SYNC_ERROR_KEY = "last_sync_error";

const MAX_PUSH_BATCHES_PER_CYCLE = 15;

export interface SyncCycleSummary {
  skippedDueToLock: boolean;
  lockMode: SyncLockMode;
  recoveredStaleCount: number;
  pushedAppliedCount: number;
  uploadedAttachmentsCount: number;
  pulledEntriesCount: number;
  pulledAttachmentsCount: number;
  conflictsDetected: number;
  failedCount: number;
  pendingRemaining: number;
  authRequired: boolean;
  networkError: boolean;
  errorMessage: string | null;
  nextRetryAt: string | null;
  lastSyncedAt: string | null;
}

export async function getLastSyncedAt(
  db?: MemoraDatabase
): Promise<string | null> {
  const database = db ?? (await ensureDatabaseOpen());
  const rec = await database.sync_state.get(LAST_SYNCED_AT_KEY);
  return typeof rec?.value === "string" ? rec.value : null;
}

/**
 * Executes a single full synchronization cycle (recover -> push batches -> pull incremental)
 * guarded by the cross-tab Web Locks / IndexedDB lease lock.
 */
export async function runSyncCycle(options?: {
  db?: MemoraDatabase;
  fetchImpl?: typeof fetch;
}): Promise<SyncCycleSummary> {
  const db = options?.db ?? (await ensureDatabaseOpen());

  const lockResult = await withSyncLock(
    async () => {
      const [recoveredMutations, recoveredUploads] = await Promise.all([
        recoverStaleProcessingMutations(db),
        recoverStaleUploadingAttachments(db),
      ]);
      const recoveredStaleCount = recoveredMutations + recoveredUploads;

      let pushedAppliedCount = 0;
      let uploadedAttachmentsCount = 0;
      let conflictsDetected = 0;
      let authRequired = false;
      let networkError = false;
      let errorMessage: string | null = null;
      let earliestRetryAt: string | null = null;

      // 1. Push ready local mutations in bounded batches (ensuring parent entries exist in Neon)
      for (let i = 0; i < MAX_PUSH_BATCHES_PER_CYCLE; i += 1) {
        const pushRes = await pushPendingMutationsBatch({
          db,
          fetchImpl: options?.fetchImpl,
        });

        pushedAppliedCount += pushRes.appliedCount;
        conflictsDetected += pushRes.conflictCount;

        if (
          pushRes.nextRetryAt &&
          (!earliestRetryAt || pushRes.nextRetryAt < earliestRetryAt)
        ) {
          earliestRetryAt = pushRes.nextRetryAt;
        }

        if (pushRes.authRequired) {
          authRequired = true;
          break;
        }

        if (pushRes.networkError) {
          networkError = true;
          errorMessage = "Sync paused — unable to reach server.";
          break;
        }

        if (!pushRes.hasMorePending || pushRes.attemptedCount === 0) {
          break;
        }
      }

      // 2. Direct browser-to-Cloudinary uploads for ready local photos (under the same Web Lock)
      if (!authRequired && !networkError) {
        const uploadRes = await uploadPendingAttachmentsBatch({
          db,
          fetchImpl: options?.fetchImpl,
        });

        uploadedAttachmentsCount = uploadRes.uploadedCount;

        if (
          uploadRes.nextRetryAt &&
          (!earliestRetryAt || uploadRes.nextRetryAt < earliestRetryAt)
        ) {
          earliestRetryAt = uploadRes.nextRetryAt;
        }

        if (uploadRes.authRequired) {
          authRequired = true;
        } else if (uploadRes.uploadedCount > 0) {
          // 3. Push newly enqueued Cloudinary attachment metadata mutations to Neon immediately
          for (let i = 0; i < MAX_PUSH_BATCHES_PER_CYCLE; i += 1) {
            const metaPushRes = await pushPendingMutationsBatch({
              db,
              fetchImpl: options?.fetchImpl,
            });
            pushedAppliedCount += metaPushRes.appliedCount;
            conflictsDetected += metaPushRes.conflictCount;

            if (
              metaPushRes.nextRetryAt &&
              (!earliestRetryAt || metaPushRes.nextRetryAt < earliestRetryAt)
            ) {
              earliestRetryAt = metaPushRes.nextRetryAt;
            }
            if (metaPushRes.authRequired) {
              authRequired = true;
              break;
            }
            if (metaPushRes.networkError) {
              networkError = true;
              errorMessage = "Sync paused — unable to reach server.";
              break;
            }
            if (
              !metaPushRes.hasMorePending ||
              metaPushRes.attemptedCount === 0
            ) {
              break;
            }
          }
        }
      }

      // 4. Pull incremental cloud changes if push did not hit auth/network interruption
      let pulledEntriesCount = 0;
      let pulledAttachmentsCount = 0;

      if (!authRequired && !networkError) {
        const pullRes = await pullCloudChanges({
          db,
          fetchImpl: options?.fetchImpl,
        });

        pulledEntriesCount = pullRes.entriesApplied;
        pulledAttachmentsCount = pullRes.attachmentsApplied;
        conflictsDetected += pullRes.conflictsDetected;

        if (pullRes.authRequired) {
          authRequired = true;
        } else if (pullRes.networkError) {
          networkError = true;
          errorMessage = pullRes.errorMessage;
        } else if (pullRes.errorMessage) {
          errorMessage = pullRes.errorMessage;
        }
      }

      const counts = await countMutationsByStatus(db);
      const nowIso = new Date().toISOString();
      let lastSyncedAt = await getLastSyncedAt(db);

      if (!authRequired && !networkError && !errorMessage) {
        lastSyncedAt = nowIso;
        await db.sync_state.put({
          key: LAST_SYNCED_AT_KEY,
          value: nowIso,
          updated_at: nowIso,
        });
        await db.sync_state.delete(LAST_SYNC_ERROR_KEY);
      } else if (errorMessage) {
        await db.sync_state.put({
          key: LAST_SYNC_ERROR_KEY,
          value: errorMessage,
          updated_at: nowIso,
        });
      }

      // Check earliest scheduled retry across pending mutations and pending attachment uploads
      if (!earliestRetryAt && counts.pending > 0) {
        const pendingAll = await db.sync_mutations
          .where("status")
          .equals("pending")
          .toArray();
        for (const m of pendingAll) {
          if (
            m.next_retry_at &&
            (!earliestRetryAt || m.next_retry_at < earliestRetryAt)
          ) {
            earliestRetryAt = m.next_retry_at;
          }
        }
      }

      const pendingUploads = await db.attachments
        .where("upload_state")
        .equals("pending_upload")
        .toArray();
      for (const att of pendingUploads) {
        if (
          att.deleted_at === null &&
          att.upload_next_retry_at &&
          (!earliestRetryAt || att.upload_next_retry_at < earliestRetryAt)
        ) {
          earliestRetryAt = att.upload_next_retry_at;
        }
      }

      return {
        recoveredStaleCount,
        pushedAppliedCount,
        uploadedAttachmentsCount,
        pulledEntriesCount,
        pulledAttachmentsCount,
        conflictsDetected,
        failedCount: counts.failed,
        pendingRemaining: counts.pending + counts.processing,
        authRequired,
        networkError,
        errorMessage,
        nextRetryAt: earliestRetryAt,
        lastSyncedAt,
      };
    },
    { db }
  );

  if (!lockResult.acquired || !lockResult.result) {
    const counts = await countMutationsByStatus(db);
    const lastSyncedAt = await getLastSyncedAt(db);
    return {
      skippedDueToLock: true,
      lockMode: lockResult.mode,
      recoveredStaleCount: 0,
      pushedAppliedCount: 0,
      uploadedAttachmentsCount: 0,
      pulledEntriesCount: 0,
      pulledAttachmentsCount: 0,
      conflictsDetected: 0,
      failedCount: counts.failed,
      pendingRemaining: counts.pending + counts.processing,
      authRequired: false,
      networkError: false,
      errorMessage: null,
      nextRetryAt: null,
      lastSyncedAt,
    };
  }

  return {
    skippedDueToLock: false,
    lockMode: lockResult.mode,
    ...lockResult.result,
  };
}
