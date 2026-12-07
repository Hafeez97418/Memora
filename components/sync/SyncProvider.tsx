"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getMemoraDb, isIndexedDBAvailable } from "@/lib/db/database";
import { useUserSession } from "@/components/auth/UserSessionProvider";
import { useOptionalAppLock } from "@/components/security/AppLockProvider";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useOnlineStatus } from "@/lib/hooks/use-online-status";
import { SyncCoordinator } from "@/lib/sync/sync-coordinator";
import {
  LAST_SYNC_ERROR_KEY,
  LAST_SYNCED_AT_KEY,
  type SyncCycleSummary,
} from "@/lib/sync/sync-engine";
import {
  resolveConflict,
  type ConflictResolutionChoice,
  type MergedConflictPayload,
} from "@/lib/sync/conflict-resolver";
import type {
  GlobalSyncPhase,
  SyncConflictRecord,
} from "@/lib/sync/sync-types";

interface SyncLiveSnapshot {
  pendingCount: number;
  failedCount: number;
  conflicts: SyncConflictRecord[];
  lastSyncedAt: string | null;
  lastError: string | null;
}

const EMPTY_SNAPSHOT: SyncLiveSnapshot = {
  pendingCount: 0,
  failedCount: 0,
  conflicts: [],
  lastSyncedAt: null,
  lastError: null,
};

export interface SyncContextValue {
  phase: GlobalSyncPhase;
  isOnline: boolean;
  isSyncing: boolean;
  isAuthenticated: boolean;
  pendingCount: number;
  failedCount: number;
  conflictCount: number;
  conflicts: SyncConflictRecord[];
  lastSyncedAt: string | null;
  lastError: string | null;
  lastResolutionNonce: number;
  activeConflict: SyncConflictRecord | null;
  syncNow: () => Promise<SyncCycleSummary | null>;
  retryFailed: () => Promise<SyncCycleSummary | null>;
  openConflictDialog: (entryId?: string) => void;
  closeConflictDialog: () => void;
  resolveActiveConflict: (
    conflictId: string,
    choice: ConflictResolutionChoice,
    merged?: MergedConflictPayload
  ) => Promise<void>;
}

const SyncContext = React.createContext<SyncContextValue | null>(null);

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const isOnline = useOnlineStatus();
  const { isOnlineAuthenticated, storageScope, isStorageReady } =
    useUserSession();
  const appLock = useOptionalAppLock();
  const isLocked = appLock?.isLocked ?? false;
  const isLockLoading = appLock?.isLoading ?? false;

  const [isSyncing, setIsSyncing] = React.useState(false);
  const [selectedConflictId, setSelectedConflictId] = React.useState<
    string | null
  >(null);
  const [lastResolutionNonce, setLastResolutionNonce] = React.useState(0);

  const isAuthRef = React.useRef(isOnlineAuthenticated);
  const isLockedRef = React.useRef(isLocked);

  React.useEffect(() => {
    isAuthRef.current = isOnlineAuthenticated;
    isLockedRef.current = isLocked;
  }, [isOnlineAuthenticated, isLocked]);

  const coordinatorRef = React.useRef<SyncCoordinator | null>(null);

  const liveSnapshot = useLiveQuery(async (): Promise<SyncLiveSnapshot> => {
    if (!hydrated || !isStorageReady || !isIndexedDBAvailable() || isLocked) {
      return EMPTY_SNAPSHOT;
    }

    const db = getMemoraDb(storageScope);
    const [mutations, attachments, allConflicts, lastSyncedRec, lastErrorRec] =
      await Promise.all([
        db.sync_mutations.toArray(),
        db.attachments.toArray(),
        db.sync_conflicts.toArray(),
        db.sync_state.get(LAST_SYNCED_AT_KEY),
        db.sync_state.get(LAST_SYNC_ERROR_KEY),
      ]);

    let pendingCount = 0;
    let failedCount = 0;
    for (const m of mutations) {
      if (m.status === "pending" || m.status === "processing") {
        pendingCount += 1;
      } else if (m.status === "failed") {
        failedCount += 1;
      }
    }

    for (const att of attachments) {
      if (att.deleted_at !== null || att.cloudinary_url) continue;
      const hasBlob =
        att.local_blob instanceof Blob && att.local_blob.size > 0;
      if (!hasBlob) continue;
      if (
        att.upload_state === "pending_upload" ||
        att.upload_state === "uploading"
      ) {
        pendingCount += 1;
      } else if (att.upload_state === "upload_failed") {
        failedCount += 1;
      }
    }

    const unresolvedConflicts = allConflicts
      .filter((c) => c.resolved_at === null)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return {
      pendingCount,
      failedCount,
      conflicts: unresolvedConflicts,
      lastSyncedAt:
        typeof lastSyncedRec?.value === "string" ? lastSyncedRec.value : null,
      lastError:
        typeof lastErrorRec?.value === "string" ? lastErrorRec.value : null,
    };
  }, [hydrated, isLocked, storageScope, isStorageReady]);

  const snapshot = liveSnapshot ?? EMPTY_SNAPSHOT;

  // Initialize and clean up SyncCoordinator whenever active account storage scope changes
  React.useEffect(() => {
    if (!hydrated || !isStorageReady || !isIndexedDBAvailable()) return;

    const coordinator = new SyncCoordinator({
      isAuthenticated: () => isAuthRef.current && !isLockedRef.current,
      onSyncStart: () => setIsSyncing(true),
      onSyncFinish: () => setIsSyncing(false),
    });

    coordinatorRef.current = coordinator;
    coordinator.start();

    return () => {
      coordinator.stop();
      coordinatorRef.current = null;
    };
  }, [hydrated, storageScope, isStorageReady]);

  // Trigger an automatic sync cycle once authenticated, unlocked, scoped, and online
  React.useEffect(() => {
    if (
      !hydrated ||
      !isStorageReady ||
      !isOnline ||
      !isOnlineAuthenticated ||
      isLocked ||
      isLockLoading
    ) {
      return;
    }

    const coordinator = coordinatorRef.current;
    if (!coordinator) return;

    void coordinator.triggerSync();
  }, [
    hydrated,
    isStorageReady,
    storageScope,
    isOnline,
    isOnlineAuthenticated,
    isLocked,
    isLockLoading,
  ]);

  const syncNow = React.useCallback(async () => {
    if (!coordinatorRef.current) return null;
    return coordinatorRef.current.triggerSync();
  }, []);

  const retryFailed = React.useCallback(async () => {
    if (isIndexedDBAvailable() && isStorageReady) {
      const db = getMemoraDb(storageScope);
      await db.transaction("rw", db.attachments, async () => {
        const failedAtts = await db.attachments
          .where("upload_state")
          .equals("upload_failed")
          .toArray();
        for (const att of failedAtts) {
          if (att.deleted_at !== null || att.cloudinary_url) continue;
          await db.attachments.update(att.id, {
            upload_state: "pending_upload",
            upload_attempts: 0,
            upload_next_retry_at: null,
            upload_error: null,
          });
        }
      });
    }
    if (!coordinatorRef.current) return null;
    return coordinatorRef.current.retryFailedAndSync();
  }, [isStorageReady, storageScope]);

  const openConflictDialog = React.useCallback(
    (entryId?: string) => {
      if (snapshot.conflicts.length === 0) {
        setSelectedConflictId(null);
        return;
      }
      if (entryId) {
        const match = snapshot.conflicts.find((c) => c.entry_id === entryId);
        if (match) {
          setSelectedConflictId(match.id);
          return;
        }
      }
      setSelectedConflictId(snapshot.conflicts[0].id);
    },
    [snapshot.conflicts]
  );

  const closeConflictDialog = React.useCallback(() => {
    setSelectedConflictId(null);
  }, []);

  const resolveActiveConflict = React.useCallback(
    async (
      conflictId: string,
      choice: ConflictResolutionChoice,
      merged?: MergedConflictPayload
    ) => {
      const outcome = await resolveConflict(conflictId, choice, merged);
      setLastResolutionNonce((n) => n + 1);
      setSelectedConflictId(null);
      if (outcome.requiresSync && coordinatorRef.current) {
        void coordinatorRef.current.triggerSync();
      }
    },
    []
  );

  const activeConflict = React.useMemo(() => {
    if (!selectedConflictId) return null;
    return (
      snapshot.conflicts.find((c) => c.id === selectedConflictId) ?? null
    );
  }, [selectedConflictId, snapshot.conflicts]);

  const phase: GlobalSyncPhase = React.useMemo(() => {
    if (!hydrated) return "saved_locally";
    if (!isOnline) return "offline";
    if (snapshot.conflicts.length > 0) return "conflict";
    if (isSyncing) return "syncing";
    if (snapshot.failedCount > 0) return "sync_failed";
    if (snapshot.pendingCount > 0) return "pending_sync";
    if (isOnlineAuthenticated && snapshot.lastSyncedAt !== null) {
      return "synced";
    }
    return "saved_locally";
  }, [
    hydrated,
    isOnline,
    isSyncing,
    isOnlineAuthenticated,
    snapshot.conflicts.length,
    snapshot.failedCount,
    snapshot.pendingCount,
    snapshot.lastSyncedAt,
  ]);

  const value = React.useMemo<SyncContextValue>(
    () => ({
      phase,
      isOnline,
      isSyncing,
      isAuthenticated: isOnlineAuthenticated,
      pendingCount: snapshot.pendingCount,
      failedCount: snapshot.failedCount,
      conflictCount: snapshot.conflicts.length,
      conflicts: snapshot.conflicts,
      lastSyncedAt: snapshot.lastSyncedAt,
      lastError: snapshot.lastError,
      lastResolutionNonce,
      activeConflict,
      syncNow,
      retryFailed,
      openConflictDialog,
      closeConflictDialog,
      resolveActiveConflict,
    }),
    [
      phase,
      isOnline,
      isSyncing,
      isOnlineAuthenticated,
      snapshot.pendingCount,
      snapshot.failedCount,
      snapshot.conflicts,
      snapshot.lastSyncedAt,
      snapshot.lastError,
      lastResolutionNonce,
      activeConflict,
      syncNow,
      retryFailed,
      openConflictDialog,
      closeConflictDialog,
      resolveActiveConflict,
    ]
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const ctx = React.useContext(SyncContext);
  if (!ctx) {
    throw new Error("useSync must be used within SyncProvider");
  }
  return ctx;
}

export function useOptionalSync(): SyncContextValue | null {
  return React.useContext(SyncContext);
}
