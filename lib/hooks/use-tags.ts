"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ensureDatabaseOpen, isIndexedDBAvailable } from "@/lib/db/database";
import { useOptionalAppLock } from "@/components/security/AppLockProvider";
import { useOptionalUserSession } from "@/components/auth/UserSessionProvider";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { listTagsWithCounts } from "@/lib/tags/tag-repository";
import type { TagWithCount } from "@/lib/tags/tag-types";

export interface UseTagsResult {
  tags: TagWithCount[];
  isLoading: boolean;
}

export function useTags(): UseTagsResult {
  const hydrated = useHydrated();
  const appLock = useOptionalAppLock();
  const userSession = useOptionalUserSession();
  const storageScope = userSession?.storageScope ?? "local";
  const isStorageReady = userSession?.isStorageReady ?? true;

  const canQuery =
    hydrated &&
    isStorageReady &&
    !(appLock?.isLoading ?? false) &&
    !(appLock?.isLocked ?? false);

  const data = useLiveQuery<TagWithCount[] | undefined>(async () => {
    if (!canQuery || !isIndexedDBAvailable()) return undefined;
    const db = await ensureDatabaseOpen(storageScope);
    return listTagsWithCounts(db);
  }, [canQuery, storageScope]);

  return React.useMemo(
    () => ({
      tags: canQuery ? (data ?? []) : [],
      isLoading: !canQuery || data === undefined,
    }),
    [canQuery, data]
  );
}
