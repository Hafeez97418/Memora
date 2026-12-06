import { isIndexedDBAvailable } from "@/lib/db/database";
import {
  retryAllFailedMutations,
  subscribeToLocalMutations,
} from "@/lib/sync/mutation-queue";
import { runSyncCycle, type SyncCycleSummary } from "@/lib/sync/sync-engine";

const MUTATION_DEBOUNCE_MS = 1_500;
const VISIBILITY_STALE_MS = 30_000;
const LOCK_CONTENTION_RECHECK_MS = 4_000;

export interface SyncCoordinatorCallbacks {
  isAuthenticated: () => boolean;
  onSyncStart?: () => void;
  onSyncFinish?: (summary: SyncCycleSummary) => void;
}

/**
 * Coordinates automatic background synchronization triggers:
 * - Initial authenticated mount
 * - Browser `online` reconnect events
 * - Tab `visibilitychange` (when visible and stale or pending changes exist)
 * - Debounced local Dexie mutation notifications
 * - Scheduled exponential-backoff retry timers
 * - Manual `syncNow()` and `retryFailed()` actions
 */
export class SyncCoordinator {
  private readonly callbacks: SyncCoordinatorCallbacks;
  private started = false;
  private inFlight: Promise<SyncCycleSummary | null> | null = null;
  private queuedResync = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private lastCycleCompletedAtMs = 0;
  private unsubscribeMutations: (() => void) | null = null;

  constructor(callbacks: SyncCoordinatorCallbacks) {
    this.callbacks = callbacks;
  }

  public start(): void {
    if (this.started || typeof window === "undefined") return;
    this.started = true;

    window.addEventListener("online", this.handleOnline);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    this.unsubscribeMutations = subscribeToLocalMutations(
      this.handleLocalMutation
    );
  }

  public stop(): void {
    if (!this.started) return;
    this.started = false;

    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleOnline);
    }
    if (typeof document !== "undefined") {
      document.removeEventListener(
        "visibilitychange",
        this.handleVisibilityChange
      );
    }
    this.unsubscribeMutations?.();
    this.unsubscribeMutations = null;

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  public canAttemptNetworkSync(): boolean {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return false;
    }
    if (!isIndexedDBAvailable()) {
      return false;
    }
    return this.callbacks.isAuthenticated();
  }

  public scheduleDebouncedSync(delayMs = MUTATION_DEBOUNCE_MS): void {
    if (!this.started || !this.canAttemptNetworkSync()) return;

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.triggerSync();
    }, delayMs);
  }

  public async triggerSync(): Promise<SyncCycleSummary | null> {
    if (!this.canAttemptNetworkSync()) {
      return null;
    }

    if (this.inFlight) {
      this.queuedResync = true;
      return this.inFlight;
    }

    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }

    this.callbacks.onSyncStart?.();

    const run = async (): Promise<SyncCycleSummary | null> => {
      try {
        const summary = await runSyncCycle();
        this.lastCycleCompletedAtMs = Date.now();
        this.callbacks.onSyncFinish?.(summary);

        if (summary.skippedDueToLock && summary.pendingRemaining > 0) {
          this.scheduleRetryAt(Date.now() + LOCK_CONTENTION_RECHECK_MS);
        } else if (summary.nextRetryAt && !summary.authRequired) {
          const targetMs = Date.parse(summary.nextRetryAt);
          if (!Number.isNaN(targetMs)) {
            this.scheduleRetryAt(targetMs);
          }
        }

        return summary;
      } catch {
        return null;
      } finally {
        this.inFlight = null;
        if (this.queuedResync && this.started && this.canAttemptNetworkSync()) {
          this.queuedResync = false;
          this.scheduleDebouncedSync(300);
        }
      }
    };

    this.inFlight = run();
    return this.inFlight;
  }

  public async retryFailedAndSync(): Promise<SyncCycleSummary | null> {
    if (!isIndexedDBAvailable()) return null;
    await retryAllFailedMutations();
    return this.triggerSync();
  }

  private scheduleRetryAt(targetMs: number): void {
    if (!this.started) return;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    const delayMs = Math.max(1_000, targetMs - Date.now());
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.canAttemptNetworkSync()) {
        void this.triggerSync();
      }
    }, delayMs);
  }

  private readonly handleLocalMutation = (): void => {
    this.scheduleDebouncedSync(MUTATION_DEBOUNCE_MS);
  };

  private readonly handleOnline = (): void => {
    if (this.canAttemptNetworkSync()) {
      void this.triggerSync();
    }
  };

  private readonly handleVisibilityChange = (): void => {
    if (
      typeof document !== "undefined" &&
      document.visibilityState === "visible" &&
      this.canAttemptNetworkSync()
    ) {
      const elapsed = Date.now() - this.lastCycleCompletedAtMs;
      if (elapsed >= VISIBILITY_STALE_MS) {
        void this.triggerSync();
      }
    }
  };
}
