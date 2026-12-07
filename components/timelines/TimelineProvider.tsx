"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ensureDatabaseOpen,
  isIndexedDBAvailable,
} from "@/lib/db/database";
import { CURRENT_USER_ID_KEY } from "@/lib/sync/pull-changes";
import type { LocalTimelineRecord } from "@/lib/types/journal";
import type {
  TimelineInvitationDto,
  TimelineSummaryDto,
} from "@/lib/services/collaboration-service";
import { useUserSession } from "@/components/auth/UserSessionProvider";
import { useOptionalAppLock } from "@/components/security/AppLockProvider";
import { useOptionalSync } from "@/components/sync/SyncProvider";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useOnlineStatus } from "@/lib/hooks/use-online-status";

export const PERSONAL_TIMELINE_SELECTION = "personal" as const;

function selectionStorageKey(scope: string): string {
  return `memora_selected_timeline_v1:${scope}`;
}

const timelineSelectionListeners = new Set<() => void>();

function subscribeTimelineSelection(listener: () => void): () => void {
  timelineSelectionListeners.add(listener);
  if (typeof window !== "undefined") {
    window.addEventListener("storage", listener);
  }
  return () => {
    timelineSelectionListeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", listener);
    }
  };
}

function notifyTimelineSelectionListeners(): void {
  for (const listener of timelineSelectionListeners) {
    listener();
  }
}

function readTimelineSelectionSnapshot(scope: string): string {
  if (typeof window === "undefined") {
    return PERSONAL_TIMELINE_SELECTION;
  }
  try {
    return (
      window.localStorage.getItem(selectionStorageKey(scope)) ||
      PERSONAL_TIMELINE_SELECTION
    );
  } catch {
    return PERSONAL_TIMELINE_SELECTION;
  }
}

export interface TimelineContextValue {
  timelines: LocalTimelineRecord[];
  personalTimeline: LocalTimelineRecord | null;
  sharedTimelines: LocalTimelineRecord[];
  /** `"personal"` or a shared timeline UUID */
  selectedTimelineId: string;
  selectedTimeline: LocalTimelineRecord | null;
  isPersonalSelected: boolean;
  /** Canonical PostgreSQL user UUID for entry author ownership UI checks */
  currentAccountId: string | null;
  pendingInvitations: TimelineInvitationDto[];
  isRefreshing: boolean;
  selectTimeline: (timelineId: string) => void;
  refreshTimelines: () => Promise<void>;
}

const TimelineContext = React.createContext<TimelineContextValue | null>(null);

export function TimelineProvider({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const isOnline = useOnlineStatus();
  const { isOnlineAuthenticated, storageScope, isStorageReady } =
    useUserSession();
  const appLock = useOptionalAppLock();
  const sync = useOptionalSync();
  const isLocked = appLock?.isLocked ?? false;
  const isLockLoading = appLock?.isLoading ?? false;

  const selectedTimelineId = React.useSyncExternalStore(
    subscribeTimelineSelection,
    () =>
      hydrated && isStorageReady
        ? readTimelineSelectionSnapshot(storageScope)
        : PERSONAL_TIMELINE_SELECTION,
    () => PERSONAL_TIMELINE_SELECTION
  );
  const [pendingInvitations, setPendingInvitations] = React.useState<
    TimelineInvitationDto[]
  >([]);
  const [fetchedAccountId, setFetchedAccountId] = React.useState<string | null>(
    null
  );
  const [isRefreshing, setIsRefreshing] = React.useState(false);

  const selectTimeline = React.useCallback(
    (timelineId: string) => {
      const next = timelineId || PERSONAL_TIMELINE_SELECTION;
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(selectionStorageKey(storageScope), next);
        } catch {
          // Ignore localStorage restrictions
        }
      }
      notifyTimelineSelectionListeners();
    },
    [storageScope]
  );

  // Reactive Dexie query for offline-first timelines & canonical account ID
  const liveData = useLiveQuery(async () => {
    if (
      !hydrated ||
      !isStorageReady ||
      !isIndexedDBAvailable() ||
      isLocked ||
      isLockLoading
    ) {
      return undefined;
    }

    const db = await ensureDatabaseOpen(storageScope);
    const [allTimelines, userIdRec] = await Promise.all([
      db.timelines.toArray(),
      db.sync_state.get(CURRENT_USER_ID_KEY),
    ]);

    const sorted = allTimelines.sort((a, b) => {
      if (a.is_personal !== b.is_personal) return a.is_personal ? -1 : 1;
      return b.updated_at.localeCompare(a.updated_at);
    });

    return {
      timelines: sorted,
      storedAccountId:
        typeof userIdRec?.value === "string" ? userIdRec.value : null,
    };
  }, [hydrated, isStorageReady, storageScope, isLocked, isLockLoading]);

  const refreshTimelines = React.useCallback(async () => {
    if (
      !hydrated ||
      !isStorageReady ||
      !isOnline ||
      !isOnlineAuthenticated ||
      isLocked ||
      !isIndexedDBAvailable()
    ) {
      return;
    }

    setIsRefreshing(true);
    try {
      const [tlRes, invRes, meRes] = await Promise.all([
        fetch("/api/timelines", {
          credentials: "same-origin",
          cache: "no-store",
        }),
        fetch("/api/invitations", {
          credentials: "same-origin",
          cache: "no-store",
        }),
        fetch("/api/auth/me", {
          credentials: "same-origin",
          cache: "no-store",
        }),
      ]);

      const nowIso = new Date().toISOString();
      const db = await ensureDatabaseOpen(storageScope);

      if (meRes.ok) {
        const meBody = (await meRes.json()) as {
          user?: { id?: string };
        };
        if (meBody.user?.id) {
          setFetchedAccountId(meBody.user.id);
          await db.sync_state.put({
            key: CURRENT_USER_ID_KEY,
            value: meBody.user.id,
            updated_at: nowIso,
          });
        }
      }

      if (tlRes.ok) {
        const tlBody = (await tlRes.json()) as {
          timelines?: TimelineSummaryDto[];
        };
        const serverTimelines = tlBody.timelines ?? [];
        const serverIds = new Set(serverTimelines.map((t) => t.id));

        await db.transaction("rw", db.timelines, async () => {
          const existing = await db.timelines.toArray();
          for (const item of serverTimelines) {
            await db.timelines.put({
              id: item.id,
              owner_id: item.ownerId,
              title: item.title,
              description: item.description ?? null,
              is_personal: item.isPersonal,
              role: item.role,
              member_count: item.memberCount,
              entry_count: item.entryCount,
              access_revoked: false,
              updated_at: item.updatedAt,
              synced_at: nowIso,
            });
          }

          for (const localTl of existing) {
            if (!localTl.is_personal && !serverIds.has(localTl.id)) {
              await db.timelines.update(localTl.id, {
                access_revoked: true,
                synced_at: nowIso,
              });
            }
          }
        });
      }

      if (invRes.ok) {
        const invBody = (await invRes.json()) as {
          invitations?: TimelineInvitationDto[];
        };
        setPendingInvitations(invBody.invitations ?? []);
      }
    } catch {
      // Offline or transient network error — keep cached Dexie timelines intact
    } finally {
      setIsRefreshing(false);
    }
  }, [
    hydrated,
    isStorageReady,
    isOnline,
    isOnlineAuthenticated,
    isLocked,
    storageScope,
  ]);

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
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) {
        void refreshTimelines();
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    hydrated,
    isStorageReady,
    isOnline,
    isOnlineAuthenticated,
    isLocked,
    isLockLoading,
    refreshTimelines,
    sync?.lastSyncedAt,
  ]);

  const timelines = React.useMemo(
    () => liveData?.timelines ?? [],
    [liveData?.timelines]
  );

  const personalTimeline = React.useMemo(
    () => timelines.find((t) => t.is_personal) ?? null,
    [timelines]
  );

  const sharedTimelines = React.useMemo(
    () => timelines.filter((t) => !t.is_personal),
    [timelines]
  );

  const selectedTimeline = React.useMemo(() => {
    if (selectedTimelineId === PERSONAL_TIMELINE_SELECTION) {
      return personalTimeline;
    }
    return sharedTimelines.find((t) => t.id === selectedTimelineId) ?? null;
  }, [selectedTimelineId, personalTimeline, sharedTimelines]);

  const isPersonalSelected =
    selectedTimelineId === PERSONAL_TIMELINE_SELECTION ||
    Boolean(selectedTimeline?.is_personal);

  const currentAccountId = fetchedAccountId ?? liveData?.storedAccountId ?? null;

  const value = React.useMemo<TimelineContextValue>(
    () => ({
      timelines,
      personalTimeline,
      sharedTimelines,
      selectedTimelineId:
        selectedTimelineId !== PERSONAL_TIMELINE_SELECTION && !selectedTimeline
          ? PERSONAL_TIMELINE_SELECTION
          : selectedTimelineId,
      selectedTimeline,
      isPersonalSelected,
      currentAccountId,
      pendingInvitations,
      isRefreshing,
      selectTimeline,
      refreshTimelines,
    }),
    [
      timelines,
      personalTimeline,
      sharedTimelines,
      selectedTimelineId,
      selectedTimeline,
      isPersonalSelected,
      currentAccountId,
      pendingInvitations,
      isRefreshing,
      selectTimeline,
      refreshTimelines,
    ]
  );

  return (
    <TimelineContext.Provider value={value}>
      {children}
    </TimelineContext.Provider>
  );
}

export function useTimelines(): TimelineContextValue {
  const ctx = React.useContext(TimelineContext);
  if (!ctx) {
    throw new Error("useTimelines must be used within TimelineProvider");
  }
  return ctx;
}

export function useOptionalTimelines(): TimelineContextValue | null {
  return React.useContext(TimelineContext);
}
