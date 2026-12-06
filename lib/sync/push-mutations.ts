import { ensureDatabaseOpen, type MemoraDatabase } from "@/lib/db/database";
import { claimPendingMutations } from "@/lib/sync/mutation-queue";
import { createConflictFromPushInTx } from "@/lib/sync/conflict-resolver";
import {
  computeNextRetryIso,
  hasExceededMaxAttempts,
  isRetryableHttpStatus,
  parseRetryAfterMs,
} from "@/lib/sync/retry-policy";
import type {
  SyncMutationRecord,
  SyncPushMutationResult,
  SyncPushResponse,
} from "@/lib/sync/sync-types";
import type { LocalJournalEntry } from "@/lib/types/journal";
import { EMPTY_TIPTAP_DOC, markdownToTiptapJson } from "@/lib/utils/markdown";

export const SYNC_PUSH_BATCH_SIZE = 20;

export interface PushBatchResult {
  attemptedCount: number;
  appliedCount: number;
  conflictCount: number;
  failedCount: number;
  retryScheduledCount: number;
  authRequired: boolean;
  networkError: boolean;
  hasMorePending: boolean;
  nextRetryAt: string | null;
}

function buildFallbackLocalEntry(
  mutation: SyncMutationRecord
): LocalJournalEntry {
  const p = mutation.payload;
  const bodyMarkdown = typeof p.bodyMarkdown === "string" ? p.bodyMarkdown : "";
  return {
    id: mutation.entity_id,
    title: typeof p.title === "string" ? p.title : "",
    body_markdown: bodyMarkdown,
    body_json: bodyMarkdown
      ? markdownToTiptapJson(bodyMarkdown)
      : EMPTY_TIPTAP_DOC,
    entry_date:
      typeof p.entryDate === "string"
        ? p.entryDate
        : new Date().toISOString().slice(0, 10),
    created_at: mutation.created_at,
    updated_at: mutation.updated_at,
    location_name: typeof p.locationName === "string" ? p.locationName : null,
    latitude: typeof p.latitude === "number" ? p.latitude : null,
    longitude: typeof p.longitude === "number" ? p.longitude : null,
    version: (mutation.base_version ?? 0) + 1,
    server_version: mutation.base_version,
    deleted_at:
      mutation.operation === "delete"
        ? typeof p.deletedAt === "string"
          ? p.deletedAt
          : mutation.updated_at
        : null,
    sync_state: "conflict",
    tags: Array.isArray(p.tags)
      ? p.tags.filter((t): t is string => typeof t === "string")
      : [],
    visibility: typeof p.timelineId === "string" ? "shared" : "private",
    timeline_id: typeof p.timelineId === "string" ? p.timelineId : null,
    timeline_name: null,
  };
}

async function releaseClaimedForAuth(
  db: MemoraDatabase,
  claimed: SyncMutationRecord[]
): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.transaction("rw", [db.sync_mutations, db.entries], async () => {
    for (const item of claimed) {
      await db.sync_mutations.update(item.id, {
        status: "pending",
        attempt_count: Math.max(0, item.attempt_count - 1),
        next_retry_at: null,
        updated_at: nowIso,
      });

      if (item.entity_type === "entry") {
        const entry = await db.entries.get(item.entity_id);
        if (entry && entry.deleted_at === null) {
          await db.entries.update(item.entity_id, {
            sync_state: "pending_sync",
          });
        }
      }
    }
  });
}

async function scheduleRetryOrFail(
  db: MemoraDatabase,
  claimed: SyncMutationRecord[],
  options: {
    errorMessage: string;
    retryable: boolean;
    retryAfterMs?: number | null;
  }
): Promise<{
  failedCount: number;
  retryScheduledCount: number;
  earliestRetryAt: string | null;
}> {
  const nowIso = new Date().toISOString();
  let failedCount = 0;
  let retryScheduledCount = 0;
  let earliestRetryAt: string | null = null;

  await db.transaction("rw", [db.sync_mutations, db.entries], async () => {
    for (const item of claimed) {
      const shouldFail =
        !options.retryable || hasExceededMaxAttempts(item.attempt_count);

      if (shouldFail) {
        await db.sync_mutations.update(item.id, {
          status: "failed",
          next_retry_at: null,
          last_error: options.errorMessage,
          updated_at: nowIso,
        });
        failedCount += 1;

        if (item.entity_type === "entry") {
          const entry = await db.entries.get(item.entity_id);
          if (entry && entry.deleted_at === null) {
            await db.entries.update(item.entity_id, {
              sync_state: "sync_failed",
            });
          }
        }
      } else {
        const nextRetryAt = computeNextRetryIso(item.attempt_count, {
          retryAfterMs: options.retryAfterMs,
        });
        await db.sync_mutations.update(item.id, {
          status: "pending",
          next_retry_at: nextRetryAt,
          last_error: options.errorMessage,
          updated_at: nowIso,
        });
        retryScheduledCount += 1;
        if (!earliestRetryAt || nextRetryAt < earliestRetryAt) {
          earliestRetryAt = nextRetryAt;
        }

        if (item.entity_type === "entry") {
          const entry = await db.entries.get(item.entity_id);
          if (entry && entry.deleted_at === null) {
            await db.entries.update(item.entity_id, {
              sync_state: "pending_sync",
            });
          }
        }
      }
    }
  });

  return { failedCount, retryScheduledCount, earliestRetryAt };
}

/**
 * Claims one batch of ready pending mutations and pushes them to `POST /api/v1/sync/push`.
 */
export async function pushPendingMutationsBatch(options?: {
  db?: MemoraDatabase;
  batchSize?: number;
  fetchImpl?: typeof fetch;
}): Promise<PushBatchResult> {
  const db = options?.db ?? (await ensureDatabaseOpen());
  const batchSize = options?.batchSize ?? SYNC_PUSH_BATCH_SIZE;
  const fetchFn = options?.fetchImpl ?? fetch;

  const claimed = await claimPendingMutations(batchSize, db);
  if (claimed.length === 0) {
    return {
      attemptedCount: 0,
      appliedCount: 0,
      conflictCount: 0,
      failedCount: 0,
      retryScheduledCount: 0,
      authRequired: false,
      networkError: false,
      hasMorePending: false,
      nextRetryAt: null,
    };
  }

  let response: Response;
  try {
    response = await fetchFn("/api/v1/sync/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({
        mutations: claimed.map((m) => ({
          id: m.id,
          entityType: m.entity_type,
          entityId: m.entity_id,
          operation: m.operation,
          baseVersion: m.base_version,
          payload: m.payload,
          clientUpdatedAt: m.updated_at,
        })),
      }),
    });
  } catch {
    const outcome = await scheduleRetryOrFail(db, claimed, {
      errorMessage: "Unable to reach sync server. Will retry automatically.",
      retryable: true,
    });
    return {
      attemptedCount: claimed.length,
      appliedCount: 0,
      conflictCount: 0,
      failedCount: outcome.failedCount,
      retryScheduledCount: outcome.retryScheduledCount,
      authRequired: false,
      networkError: true,
      hasMorePending: false,
      nextRetryAt: outcome.earliestRetryAt,
    };
  }

  if (response.status === 401) {
    await releaseClaimedForAuth(db, claimed);
    return {
      attemptedCount: claimed.length,
      appliedCount: 0,
      conflictCount: 0,
      failedCount: 0,
      retryScheduledCount: 0,
      authRequired: true,
      networkError: false,
      hasMorePending: false,
      nextRetryAt: null,
    };
  }

  if (!response.ok) {
    const retryable = isRetryableHttpStatus(response.status);
    const retryAfterMs = parseRetryAfterMs(response.headers.get("Retry-After"));
    let serverMessage = `Sync push failed (HTTP ${response.status}).`;
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (body?.error?.message) {
        serverMessage = body.error.message;
      }
    } catch {
      // Ignore unparseable error body
    }

    const outcome = await scheduleRetryOrFail(db, claimed, {
      errorMessage: serverMessage,
      retryable,
      retryAfterMs,
    });

    return {
      attemptedCount: claimed.length,
      appliedCount: 0,
      conflictCount: 0,
      failedCount: outcome.failedCount,
      retryScheduledCount: outcome.retryScheduledCount,
      authRequired: false,
      networkError: retryable,
      hasMorePending: false,
      nextRetryAt: outcome.earliestRetryAt,
    };
  }

  let data: SyncPushResponse;
  try {
    data = (await response.json()) as SyncPushResponse;
  } catch {
    const outcome = await scheduleRetryOrFail(db, claimed, {
      errorMessage: "Invalid response from sync server.",
      retryable: true,
    });
    return {
      attemptedCount: claimed.length,
      appliedCount: 0,
      conflictCount: 0,
      failedCount: outcome.failedCount,
      retryScheduledCount: outcome.retryScheduledCount,
      authRequired: false,
      networkError: true,
      hasMorePending: false,
      nextRetryAt: outcome.earliestRetryAt,
    };
  }

  const claimedById = new Map(claimed.map((m) => [m.id, m]));
  const resultById = new Map<string, SyncPushMutationResult>(
    (data.results ?? []).map((r) => [r.mutationId, r])
  );

  let appliedCount = 0;
  let conflictCount = 0;
  let failedCount = 0;
  let retryScheduledCount = 0;
  let earliestRetryAt: string | null = null;

  const nowIso = new Date().toISOString();

  await db.transaction(
    "rw",
    [db.entries, db.attachments, db.sync_mutations, db.sync_conflicts],
    async () => {
      for (const mutation of claimed) {
        // If this mutation was already removed (e.g., superseded by explicit conflict resolution)
        // while its HTTP request was in-flight, safely ignore its stale response.
        const stillExists = await db.sync_mutations.get(mutation.id);
        if (!stillExists) {
          continue;
        }

        const result = resultById.get(mutation.id);

        if (!result) {
          // Server omitted this mutation — schedule safe retry
          const nextRetryAt = computeNextRetryIso(mutation.attempt_count);
          await db.sync_mutations.update(mutation.id, {
            status: "pending",
            next_retry_at: nextRetryAt,
            last_error: "Missing acknowledgement from server.",
            updated_at: nowIso,
          });
          retryScheduledCount += 1;
          if (!earliestRetryAt || nextRetryAt < earliestRetryAt) {
            earliestRetryAt = nextRetryAt;
          }
          continue;
        }

        if (result.status === "applied" || result.status === "already_applied") {
          await db.sync_mutations.delete(mutation.id);
          appliedCount += 1;

          if (mutation.entity_type === "entry") {
            // Check if the user typed newer edits while this mutation was in-flight
            const followUpMutations = (
              await db.sync_mutations
                .where("[entity_type+entity_id]")
                .equals(["entry", mutation.entity_id])
                .toArray()
            ).filter(
              (m) => m.status === "pending" || m.status === "failed"
            );

            // Rebase queued follow-up mutations onto the newly acknowledged server version
            if (
              typeof result.serverVersion === "number" &&
              followUpMutations.length > 0
            ) {
              for (const nextMut of followUpMutations) {
                if (
                  nextMut.operation === "update" ||
                  nextMut.operation === "delete"
                ) {
                  await db.sync_mutations.update(nextMut.id, {
                    base_version: result.serverVersion,
                  });
                }
              }
            }

            const existingEntry = await db.entries.get(mutation.entity_id);
            if (mutation.operation === "delete" && followUpMutations.length === 0) {
              if (existingEntry) {
                await db.entries.update(mutation.entity_id, {
                  server_version:
                    result.serverVersion ?? existingEntry.server_version ?? null,
                  version: result.serverVersion ?? existingEntry.version,
                  sync_state: "synced",
                });
              }
            } else if (existingEntry) {
              const hasFollowUp = followUpMutations.length > 0;
              const nextServerVersion =
                result.serverVersion ?? existingEntry.server_version ?? 1;

              await db.entries.update(mutation.entity_id, {
                server_version: nextServerVersion,
                version: hasFollowUp
                  ? Math.max(existingEntry.version, nextServerVersion)
                  : nextServerVersion,
                sync_state: hasFollowUp ? "pending_sync" : "synced",
              });
            }
          } else if (mutation.entity_type === "attachment") {
            const existingAttachment = await db.attachments.get(
              mutation.entity_id
            );
            if (existingAttachment) {
              if (mutation.operation === "delete") {
                await db.attachments.delete(mutation.entity_id);
              } else {
                await db.attachments.update(mutation.entity_id, {
                  server_synced: true,
                });
              }
            }
          }
          continue;
        }

        if (result.status === "conflict") {
          const original = claimedById.get(mutation.id) ?? mutation;
          if (mutation.entity_type === "entry" && result.conflictEntry) {
            const existingEntry = await db.entries.get(mutation.entity_id);
            // Ignore stale conflict responses for versions the local entry already reconciled past
            if (
              existingEntry?.server_version !== null &&
              existingEntry?.server_version !== undefined &&
              existingEntry.server_version >= result.conflictEntry.version
            ) {
              await db.sync_mutations.delete(mutation.id);
              continue;
            }
            conflictCount += 1;
            const localEntry =
              existingEntry ?? buildFallbackLocalEntry(original);
            await createConflictFromPushInTx(db, {
              localEntry,
              cloudEntry: result.conflictEntry,
              mutation: original,
            });
          } else {
            conflictCount += 1;
            await db.sync_mutations.update(mutation.id, {
              status: "conflict",
              next_retry_at: null,
              last_error: "Conflict detected during cloud synchronization.",
              updated_at: nowIso,
            });
            if (mutation.entity_type === "entry") {
              await db.entries.update(mutation.entity_id, {
                sync_state: "conflict",
              });
            }
          }
          continue;
        }

        // Rejected
        const retryable = result.error?.retryable === true;
        const message =
          result.error?.message ?? "Sync mutation was rejected by server.";

        if (!retryable || hasExceededMaxAttempts(mutation.attempt_count)) {
          await db.sync_mutations.update(mutation.id, {
            status: "failed",
            next_retry_at: null,
            last_error: message,
            updated_at: nowIso,
          });
          failedCount += 1;

          if (mutation.entity_type === "entry") {
            const entry = await db.entries.get(mutation.entity_id);
            if (entry && entry.deleted_at === null) {
              await db.entries.update(mutation.entity_id, {
                sync_state: "sync_failed",
              });
            }
          }
        } else {
          const nextRetryAt = computeNextRetryIso(mutation.attempt_count);
          await db.sync_mutations.update(mutation.id, {
            status: "pending",
            next_retry_at: nextRetryAt,
            last_error: message,
            updated_at: nowIso,
          });
          retryScheduledCount += 1;
          if (!earliestRetryAt || nextRetryAt < earliestRetryAt) {
            earliestRetryAt = nextRetryAt;
          }

          if (mutation.entity_type === "entry") {
            const entry = await db.entries.get(mutation.entity_id);
            if (entry && entry.deleted_at === null) {
              await db.entries.update(mutation.entity_id, {
                sync_state: "pending_sync",
              });
            }
          }
        }
      }
    }
  );

  // Check whether more immediately-ready pending mutations remain
  const remainingPending = await db.sync_mutations
    .where("status")
    .equals("pending")
    .toArray();
  const checkNowIso = new Date().toISOString();
  const hasMorePending = remainingPending.some(
    (m) => !m.next_retry_at || m.next_retry_at <= checkNowIso
  );

  return {
    attemptedCount: claimed.length,
    appliedCount,
    conflictCount,
    failedCount,
    retryScheduledCount,
    authRequired: false,
    networkError: false,
    hasMorePending,
    nextRetryAt: earliestRetryAt,
  };
}
