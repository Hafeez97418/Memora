import { v4 as uuidv4 } from "uuid";
import { ensureDatabaseOpen, type MemoraDatabase } from "@/lib/db/database";

export const SYNC_LOCK_NAME = "memora-cloud-sync-v1";
export const SYNC_LEASE_KEY = "sync_lease";
export const SYNC_LEASE_TTL_MS = 45_000;

export type SyncLockMode = "web-locks" | "idb-lease";

export interface SyncLockResult<T> {
  acquired: boolean;
  mode: SyncLockMode;
  result?: T;
}

interface SyncLeaseValue {
  ownerId: string;
  acquiredAt: string;
  expiresAt: string;
}

export function isWebLocksSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.locks !== "undefined" &&
    typeof navigator.locks.request === "function"
  );
}

/**
 * Acquires a best-effort IndexedDB lease when Web Locks API is unavailable.
 * Uses an atomic Dexie rw transaction on `sync_state` so concurrent tabs
 * cannot silently overwrite an active, unexpired lease.
 */
async function acquireIdbLease(
  db: MemoraDatabase,
  ownerId: string,
  ttlMs: number
): Promise<boolean> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + ttlMs).toISOString();

  return db.transaction("rw", db.sync_state, async () => {
    const existing = await db.sync_state.get(SYNC_LEASE_KEY);
    if (existing && typeof existing.value === "object" && existing.value !== null) {
      const lease = existing.value as Partial<SyncLeaseValue>;
      if (
        lease.ownerId &&
        lease.ownerId !== ownerId &&
        typeof lease.expiresAt === "string" &&
        lease.expiresAt > nowIso
      ) {
        return false;
      }
    }

    await db.sync_state.put({
      key: SYNC_LEASE_KEY,
      value: {
        ownerId,
        acquiredAt: nowIso,
        expiresAt: expiresIso,
      } satisfies SyncLeaseValue,
      updated_at: nowIso,
    });
    return true;
  });
}

async function releaseIdbLease(
  db: MemoraDatabase,
  ownerId: string
): Promise<void> {
  try {
    await db.transaction("rw", db.sync_state, async () => {
      const existing = await db.sync_state.get(SYNC_LEASE_KEY);
      if (
        existing &&
        typeof existing.value === "object" &&
        existing.value !== null &&
        (existing.value as Partial<SyncLeaseValue>).ownerId === ownerId
      ) {
        await db.sync_state.delete(SYNC_LEASE_KEY);
      }
    });
  } catch {
    // Lease expires automatically after TTL if tab closes abruptly
  }
}

/**
 * Runs a cloud sync cycle under an exclusive cross-tab lock so two browser tabs
 * never execute concurrent push/pull cycles against the same IndexedDB queue.
 *
 * Local Dexie reads and writes NEVER acquire this lock, so writing in one tab
 * remains completely non-blocking while another tab syncs.
 */
export async function withSyncLock<T>(
  task: () => Promise<T>,
  options?: {
    db?: MemoraDatabase;
    lockName?: string;
    leaseTtlMs?: number;
  }
): Promise<SyncLockResult<T>> {
  const db = options?.db ?? (await ensureDatabaseOpen());
  const lockName = options?.lockName ?? `${SYNC_LOCK_NAME}:${db.name}`;

  if (isWebLocksSupported()) {
    return navigator.locks.request(
      lockName,
      { ifAvailable: true },
      async (lock) => {
        if (!lock) {
          return {
            acquired: false,
            mode: "web-locks" as const,
          };
        }

        const result = await task();
        return {
          acquired: true,
          mode: "web-locks" as const,
          result,
        };
      }
    );
  }

  // Fallback for environments without Web Locks API: best-effort IndexedDB lease
  const ownerId = uuidv4();
  const ttlMs = options?.leaseTtlMs ?? SYNC_LEASE_TTL_MS;

  const acquired = await acquireIdbLease(db, ownerId, ttlMs);
  if (!acquired) {
    return {
      acquired: false,
      mode: "idb-lease",
    };
  }

  try {
    const result = await task();
    return {
      acquired: true,
      mode: "idb-lease",
      result,
    };
  } finally {
    await releaseIdbLease(db, ownerId);
  }
}
