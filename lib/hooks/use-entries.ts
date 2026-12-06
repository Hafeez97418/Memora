"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import type {
  JournalEntry,
  LocalEntryAttachment,
  LocalJournalEntry,
} from "@/lib/types/journal";
import { ensureDatabaseOpen, isIndexedDBAvailable } from "@/lib/db/database";
import { toJournalEntryPreview } from "@/lib/db/entry-repository";
import { useOptionalAppLock } from "@/components/security/AppLockProvider";
import { useHydrated } from "./use-hydrated";

interface UseEntriesResult {
  entries: JournalEntry[];
  rawEntries: LocalJournalEntry[];
  isLoading: boolean;
  error: string | null;
}

interface QueryPayload {
  entries: JournalEntry[];
  rawEntries: LocalJournalEntry[];
  error: string | null;
}

export function useEntries(): UseEntriesResult {
  const hydrated = useHydrated();
  const appLock = useOptionalAppLock();
  const canQueryLocalDb =
    hydrated && !(appLock?.isLoading ?? false) && !(appLock?.isLocked ?? false);

  const data = useLiveQuery<QueryPayload | undefined>(
    async () => {
      if (!canQueryLocalDb || !isIndexedDBAvailable()) {
        return undefined;
      }

      try {
        const db = await ensureDatabaseOpen();
        const [allEntries, allAttachments] = await Promise.all([
          db.entries.toArray(),
          db.attachments.toArray(),
        ]);

        const activeEntries = allEntries
          .filter((entry) => entry.deleted_at === null)
          .sort((a, b) => {
            const byDate = b.entry_date.localeCompare(a.entry_date);
            if (byDate !== 0) return byDate;
            return b.updated_at.localeCompare(a.updated_at);
          });

        const attachmentsByEntry = new Map<string, LocalEntryAttachment[]>();
        for (const attachment of allAttachments) {
          if (attachment.deleted_at !== null) continue;
          const bucket = attachmentsByEntry.get(attachment.entry_id) ?? [];
          bucket.push(attachment);
          attachmentsByEntry.set(attachment.entry_id, bucket);
        }

        const previews = activeEntries.map((entry) =>
          toJournalEntryPreview(entry, attachmentsByEntry.get(entry.id) ?? [])
        );

        return {
          entries: previews,
          rawEntries: activeEntries,
          error: null,
        };
      } catch (err) {
        return {
          entries: [],
          rawEntries: [],
          error:
            err instanceof Error
              ? err.message
              : "Failed to read journal entries from local storage.",
        };
      }
    },
    [canQueryLocalDb]
  );

  return React.useMemo(
    () => ({
      entries: canQueryLocalDb ? (data?.entries ?? []) : [],
      rawEntries: canQueryLocalDb ? (data?.rawEntries ?? []) : [],
      isLoading: !canQueryLocalDb || data === undefined,
      error: canQueryLocalDb ? (data?.error ?? null) : null,
    }),
    [canQueryLocalDb, data]
  );
}
