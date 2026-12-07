"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import type {
  LocalEntryAttachment,
  LocalJournalEntry,
} from "@/lib/types/journal";
import { ensureDatabaseOpen, isIndexedDBAvailable } from "@/lib/db/database";
import { useOptionalAppLock } from "@/components/security/AppLockProvider";
import { useOptionalUserSession } from "@/components/auth/UserSessionProvider";
import { useHydrated } from "./use-hydrated";

interface UseEntryResult {
  entry: LocalJournalEntry | null;
  attachments: LocalEntryAttachment[];
  isLoading: boolean;
  error: string | null;
}

interface EntryQueryPayload {
  entry: LocalJournalEntry | null;
  attachments: LocalEntryAttachment[];
  error: string | null;
}

export function useEntry(entryId: string | null | undefined): UseEntryResult {
  const hydrated = useHydrated();
  const appLock = useOptionalAppLock();
  const userSession = useOptionalUserSession();
  const storageScope = userSession?.storageScope ?? "local";
  const isStorageReady = userSession?.isStorageReady ?? true;
  const canQueryLocalDb =
    hydrated &&
    isStorageReady &&
    !(appLock?.isLoading ?? false) &&
    !(appLock?.isLocked ?? false);

  const data = useLiveQuery<EntryQueryPayload | undefined>(
    async () => {
      if (!canQueryLocalDb || !isIndexedDBAvailable()) {
        return undefined;
      }

      if (!entryId) {
        return { entry: null, attachments: [], error: null };
      }

      try {
        const db = await ensureDatabaseOpen(storageScope);
        const [rawEntry, rawAttachments] = await Promise.all([
          db.entries.get(entryId),
          db.attachments.where("entry_id").equals(entryId).toArray(),
        ]);

        if (!rawEntry || rawEntry.deleted_at !== null) {
          return { entry: null, attachments: [], error: null };
        }

        const activeAttachments = rawAttachments
          .filter((item) => item.deleted_at === null)
          .sort((a, b) => a.sort_order - b.sort_order);

        return {
          entry: rawEntry,
          attachments: activeAttachments,
          error: null,
        };
      } catch (err) {
        return {
          entry: null,
          attachments: [],
          error:
            err instanceof Error
              ? err.message
              : "Failed to load this journal entry from local storage.",
        };
      }
    },
    [canQueryLocalDb, entryId, storageScope]
  );

  return React.useMemo(
    () => ({
      entry: canQueryLocalDb ? (data?.entry ?? null) : null,
      attachments: canQueryLocalDb ? (data?.attachments ?? []) : [],
      isLoading: !canQueryLocalDb || data === undefined,
      error: canQueryLocalDb ? (data?.error ?? null) : null,
    }),
    [canQueryLocalDb, data]
  );
}
