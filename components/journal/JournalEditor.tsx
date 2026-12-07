"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Eye,
  MapPin,
  Plus,
  User,
  X,
} from "lucide-react";
import type {
  EntryVisibility,
  LocalEntryAttachment,
  LocalJournalEntry,
  SaveStatus,
} from "@/lib/types/journal";
import {
  createEntry,
  deleteEntryAndAttachments,
  generateClientUuid,
  getTodayIsoDate,
  updateEntry,
} from "@/lib/db/entry-repository";
import {
  addAttachmentToEntry,
  removeAttachmentById,
  reorderEntryAttachments,
  retryAttachmentUpload,
} from "@/lib/db/attachment-repository";
import { getMemoraDb, isIndexedDBAvailable } from "@/lib/db/database";
import { MAX_ATTACHMENTS_PER_ENTRY } from "@/lib/db/schema";
import {
  EMPTY_TIPTAP_DOC,
  hasEntryContent,
  tiptapJsonToMarkdown,
} from "@/lib/utils/markdown";
import { processImageForLocalStorage } from "@/lib/utils/image-compression";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useTags } from "@/lib/hooks/use-tags";
import { normalizeTagName } from "@/lib/validation/tags";
import { EditorToolbar } from "./EditorToolbar";
import { EntryAttachments } from "./EntryAttachments";
import { EntryTitleInput } from "./EntryTitleInput";
import { ImageUploader } from "./ImageUploader";
import { SaveIndicator } from "./SaveIndicator";
import { SyncStatus } from "./SyncStatus";
import { DeleteEntryDialog } from "./DeleteEntryDialog";
import {
  VisibilitySelector,
  type VisibilityDestination,
} from "@/components/security/VisibilitySelector";
import { useOptionalSync } from "@/components/sync/SyncProvider";
import { useOptionalUserSession } from "@/components/auth/UserSessionProvider";
import { useOptionalTimelines } from "@/components/timelines/TimelineProvider";
import {
  BEFORE_SW_UPDATE_EVENT,
  type BeforeSwUpdateDetail,
} from "@/lib/pwa/pwa-store";

const AUTOSAVE_DEBOUNCE_MS = 450;

interface DraftSnapshot {
  title: string;
  entryDate: string;
  locationName: string;
  bodyJson: JSONContent;
  bodyMarkdown: string;
  tags: string[];
  visibility: EntryVisibility;
  timelineId: string | null;
  timelineName: string | null;
}

interface JournalEditorProps {
  /** Present when editing an existing entry from IndexedDB; omitted for /journal/new */
  initialEntry?: LocalJournalEntry | null;
  initialAttachments?: LocalEntryAttachment[];
  /** Live attachments fed from useEntry when editing an existing entry */
  liveAttachments?: LocalEntryAttachment[];
  backHref?: string;
  backLabel?: string;
}

export function JournalEditor({
  initialEntry = null,
  initialAttachments = [],
  liveAttachments,
  backHref = "/journal",
  backLabel = "Back to journal",
}: JournalEditorProps) {
  const router = useRouter();
  const hydrated = useHydrated();
  const sync = useOptionalSync();
  const userSession = useOptionalUserSession();
  const timelinesCtx = useOptionalTimelines();
  const storageScope = userSession?.storageScope ?? "local";
  const isStorageReady = userSession?.isStorageReady ?? true;
  const { tags: catalogTags } = useTags();
  const todayIso = hydrated ? getTodayIsoDate() : "";

  const writableTimelines = React.useMemo(
    () =>
      (timelinesCtx?.sharedTimelines ?? []).filter(
        (tl) =>
          !tl.is_personal &&
          !tl.access_revoked &&
          (tl.role === "owner" || tl.role === "contributor")
      ),
    [timelinesCtx?.sharedTimelines]
  );

  // If creating a new entry while a writable shared timeline is active, start in that shared timeline;
  // otherwise default to Private — Only Me.
  const initialWritableSharedTimeline =
    !initialEntry &&
    timelinesCtx &&
    !timelinesCtx.isPersonalSelected &&
    timelinesCtx.selectedTimeline &&
    !timelinesCtx.selectedTimeline.is_personal &&
    !timelinesCtx.selectedTimeline.access_revoked &&
    (timelinesCtx.selectedTimeline.role === "owner" ||
      timelinesCtx.selectedTimeline.role === "contributor")
      ? timelinesCtx.selectedTimeline
      : null;

  const currentAccountId = timelinesCtx?.currentAccountId ?? null;

  // Determine entry-level RBAC read-only state for existing shared entries
  const readOnlyReason = React.useMemo<string | null>(() => {
    if (!initialEntry || initialEntry.visibility !== "shared" || !initialEntry.timeline_id) {
      return null;
    }
    const tl = timelinesCtx?.sharedTimelines.find(
      (item) => item.id === initialEntry.timeline_id
    );
    if (!tl) return null;
    if (tl.access_revoked) {
      return "Your access to this shared timeline has been revoked. Your local copy is preserved here in read-only mode.";
    }
    if (tl.role === "viewer") {
      return "You have Viewer access on this shared timeline. Entries are read-only.";
    }
    if (
      tl.role === "contributor" &&
      initialEntry.author_id &&
      currentAccountId &&
      initialEntry.author_id !== currentAccountId
    ) {
      return "As a Contributor, you can read all entries in this timeline and edit or delete only your own entries.";
    }
    return null;
  }, [initialEntry, timelinesCtx?.sharedTimelines, currentAccountId]);

  const isReadOnly = Boolean(readOnlyReason);
  const isReadOnlyRef = React.useRef<boolean>(isReadOnly);
  React.useEffect(() => {
    isReadOnlyRef.current = isReadOnly;
  }, [isReadOnly]);

  const currentAccountIdRef = React.useRef<string | null>(currentAccountId);
  React.useEffect(() => {
    currentAccountIdRef.current = currentAccountId;
  }, [currentAccountId]);

  const currentAuthorDisplayName =
    userSession?.user?.name?.trim() || userSession?.user?.email?.trim() || null;
  const currentAuthorNameRef = React.useRef<string | null>(
    currentAuthorDisplayName
  );
  React.useEffect(() => {
    currentAuthorNameRef.current = currentAuthorDisplayName;
  }, [currentAuthorDisplayName]);

  const entryAuthorName =
    initialEntry?.author_name?.trim() ||
    (!initialEntry ? currentAuthorDisplayName : null);
  const isAuthoredByCurrentUser = Boolean(
    currentAccountId &&
      ((initialEntry?.author_id &&
        initialEntry.author_id === currentAccountId) ||
        !initialEntry)
  );

  // Stable client-side UUID generated lazily on first client write (avoids SSR crypto prerender errors)
  const entryIdRef = React.useRef<string | null>(initialEntry?.id ?? null);
  const ensureEntryId = React.useCallback((): string => {
    if (!entryIdRef.current) {
      entryIdRef.current = generateClientUuid();
    }
    return entryIdRef.current;
  }, []);

  const persistedRef = React.useRef<boolean>(Boolean(initialEntry));
  const [isPersisted, setIsPersisted] = React.useState<boolean>(
    Boolean(initialEntry)
  );
  const [persistedEntryId, setPersistedEntryId] = React.useState<string | null>(
    initialEntry?.id ?? null
  );

  const [title, setTitle] = React.useState<string>(initialEntry?.title ?? "");
  const [customEntryDate, setCustomEntryDate] = React.useState<string | null>(
    initialEntry?.entry_date ?? null
  );
  const entryDate = customEntryDate ?? todayIso;
  const [locationName, setLocationName] = React.useState<string>(
    initialEntry?.location_name ?? ""
  );
  const [tags, setTags] = React.useState<string[]>(initialEntry?.tags ?? []);
  const [tagInput, setTagInput] = React.useState<string>("");
  const [visibility, setVisibility] = React.useState<EntryVisibility>(() => {
    if (initialEntry) {
      return initialEntry.visibility === "shared" && initialEntry.timeline_id
        ? "shared"
        : "private";
    }
    return initialWritableSharedTimeline ? "shared" : "private";
  });
  const [timelineId, setTimelineId] = React.useState<string | null>(() => {
    if (initialEntry) {
      return initialEntry.visibility === "shared"
        ? (initialEntry.timeline_id ?? null)
        : null;
    }
    return initialWritableSharedTimeline?.id ?? null;
  });
  const [timelineName, setTimelineName] = React.useState<string | null>(() => {
    if (initialEntry) {
      return initialEntry.visibility === "shared"
        ? (initialEntry.timeline_name ?? null)
        : null;
    }
    return initialWritableSharedTimeline?.title ?? null;
  });

  const [localAttachments, setLocalAttachments] = React.useState<
    LocalEntryAttachment[]
  >(initialAttachments);

  // Keep attachments live-reactive even for newly created entries on /journal/new
  // so Cloudinary upload state updates (waiting -> uploading -> uploaded) paint immediately.
  const queriedAttachments = useLiveQuery(async () => {
    if (
      liveAttachments ||
      !hydrated ||
      !isStorageReady ||
      !persistedEntryId ||
      !isIndexedDBAvailable()
    ) {
      return undefined;
    }
    const db = getMemoraDb(storageScope);
    const rows = await db.attachments
      .where("entry_id")
      .equals(persistedEntryId)
      .toArray();
    return rows
      .filter((item) => item.deleted_at === null)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [liveAttachments, hydrated, isStorageReady, storageScope, persistedEntryId]);

  const attachments = liveAttachments ?? queriedAttachments ?? localAttachments;

  const [saveStatus, setSaveStatus] = React.useState<SaveStatus>(
    initialEntry ? "saved_locally" : "idle"
  );
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [wordCount, setWordCount] = React.useState<number>(() => {
    const md = initialEntry?.body_markdown ?? "";
    const trimmed = md.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  });

  const [isUploadingImage, setIsUploadingImage] = React.useState(false);
  const [imageError, setImageError] = React.useState<string | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const debounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const dirtyRef = React.useRef<boolean>(false);
  const isMountedRef = React.useRef<boolean>(true);
  const saveQueueRef = React.useRef<Promise<void>>(Promise.resolve());
  const isDeletedRef = React.useRef<boolean>(false);

  const latestDraftRef = React.useRef<DraftSnapshot>({
    title: initialEntry?.title ?? "",
    entryDate: initialEntry?.entry_date ?? "",
    locationName: initialEntry?.location_name ?? "",
    bodyJson: initialEntry?.body_json ?? EMPTY_TIPTAP_DOC,
    bodyMarkdown: initialEntry?.body_markdown ?? "",
    tags: initialEntry?.tags ?? [],
    visibility: initialEntry
      ? initialEntry.visibility === "shared" && initialEntry.timeline_id
        ? "shared"
        : "private"
      : initialWritableSharedTimeline
        ? "shared"
        : "private",
    timelineId: initialEntry
      ? initialEntry.visibility === "shared"
        ? (initialEntry.timeline_id ?? null)
        : null
      : (initialWritableSharedTimeline?.id ?? null),
    timelineName: initialEntry
      ? initialEntry.visibility === "shared"
        ? (initialEntry.timeline_name ?? null)
        : null
      : (initialWritableSharedTimeline?.title ?? null),
  });

  const attachmentCountRef = React.useRef<number>(attachments.length);
  React.useEffect(() => {
    attachmentCountRef.current = attachments.length;
  }, [attachments.length]);

  const persistSnapshotNow = React.useCallback(
    async (forceCreate = false): Promise<boolean> => {
      if (isDeletedRef.current || isReadOnlyRef.current) return false;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const snapshot = { ...latestDraftRef.current };
      const shouldPersist =
        forceCreate ||
        persistedRef.current ||
        hasEntryContent(
          snapshot.title,
          snapshot.bodyMarkdown,
          attachmentCountRef.current
        );

      if (!shouldPersist) {
        dirtyRef.current = false;
        return false;
      }

      dirtyRef.current = false;
      if (isMountedRef.current) {
        setSaveStatus("saving");
        setSaveError(null);
      }

      const runWrite = async (): Promise<boolean> => {
        if (isDeletedRef.current) return false;
        const id = ensureEntryId();
        const effectiveEntryDate = snapshot.entryDate || getTodayIsoDate();

        try {
          if (!persistedRef.current) {
            await createEntry({
              id,
              title: snapshot.title,
              entry_date: effectiveEntryDate,
              location_name: snapshot.locationName.trim() || null,
              body_json: snapshot.bodyJson,
              body_markdown: snapshot.bodyMarkdown,
              tags: snapshot.tags,
              visibility: snapshot.visibility,
              timeline_id:
                snapshot.visibility === "shared" ? snapshot.timelineId : null,
              timeline_name:
                snapshot.visibility === "shared" ? snapshot.timelineName : null,
              author_id: currentAccountIdRef.current,
              author_name: currentAuthorNameRef.current,
            });
            persistedRef.current = true;
            if (isMountedRef.current) {
              setIsPersisted(true);
              setPersistedEntryId(id);
            }

            // Update URL to /journal/<id> without unmounting the active editor
            if (
              typeof window !== "undefined" &&
              window.location.pathname === "/journal/new"
            ) {
              window.history.replaceState(null, "", `/journal/${id}`);
            }
          } else {
            await updateEntry(id, {
              title: snapshot.title,
              entry_date: effectiveEntryDate,
              location_name: snapshot.locationName.trim() || null,
              body_json: snapshot.bodyJson,
              body_markdown: snapshot.bodyMarkdown,
              tags: snapshot.tags,
              visibility: snapshot.visibility,
              timeline_id:
                snapshot.visibility === "shared" ? snapshot.timelineId : null,
              timeline_name:
                snapshot.visibility === "shared" ? snapshot.timelineName : null,
            });
          }

          if (isMountedRef.current && !isDeletedRef.current) {
            setSaveStatus("saved_locally");
            setSaveError(null);
          }
          return true;
        } catch (err) {
          dirtyRef.current = true;
          const message =
            err instanceof Error
              ? err.message
              : "Could not save changes to local browser storage.";
          if (isMountedRef.current) {
            setSaveStatus("save_failed");
            setSaveError(message);
          }
          return false;
        }
      };

      let succeeded = false;
      const queued = saveQueueRef.current.then(async () => {
        succeeded = await runWrite();
      });
      saveQueueRef.current = queued.catch(() => {});
      await queued;
      return succeeded;
    },
    [ensureEntryId]
  );

  const scheduleAutosave = React.useCallback(() => {
    if (isDeletedRef.current || isReadOnlyRef.current) return;
    dirtyRef.current = true;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      void persistSnapshotNow();
    }, AUTOSAVE_DEBOUNCE_MS);
  }, [persistSnapshotNow]);

  const flushIfDirty = React.useCallback(() => {
    if (dirtyRef.current && !isDeletedRef.current) {
      void persistSnapshotNow();
    }
  }, [persistSnapshotNow]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [2, 3],
        },
      }),
      Placeholder.configure({
        placeholder:
          "Begin writing your note… Everything saves locally on this device.",
      }),
    ],
    content: initialEntry?.body_json ?? EMPTY_TIPTAP_DOC,
    editable: !isReadOnly,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        "aria-label": "Journal entry body",
        class: "focus:outline-none",
      },
    },
    onUpdate: ({ editor: activeEditor }) => {
      if (isReadOnlyRef.current) return;
      const json = activeEditor.getJSON();
      const markdown = tiptapJsonToMarkdown(json);
      const plainText = activeEditor.getText().trim();
      setWordCount(plainText ? plainText.split(/\s+/).length : 0);

      latestDraftRef.current = {
        ...latestDraftRef.current,
        bodyJson: json,
        bodyMarkdown: markdown,
      };
      scheduleAutosave();
    },
    onBlur: () => {
      flushIfDirty();
    },
  });

  React.useEffect(() => {
    if (editor && editor.isEditable !== !isReadOnly) {
      editor.setEditable(!isReadOnly);
    }
  }, [editor, isReadOnly]);

  // Flush pending edits on visibility change, page hide, or component unmount
  React.useEffect(() => {
    isMountedRef.current = true;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushIfDirty();
      }
    };

    const handlePageHide = () => {
      flushIfDirty();
    };

    const handleBeforeSwUpdate = (event: Event) => {
      if (dirtyRef.current && !isDeletedRef.current && !isReadOnlyRef.current) {
        const custom = event as CustomEvent<BeforeSwUpdateDetail>;
        custom.detail?.waitUntil(persistSnapshotNow());
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener(BEFORE_SW_UPDATE_EVENT, handleBeforeSwUpdate);

    return () => {
      isMountedRef.current = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener(BEFORE_SW_UPDATE_EVENT, handleBeforeSwUpdate);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (dirtyRef.current && !isDeletedRef.current) {
        void persistSnapshotNow();
      }
    };
  }, [flushIfDirty, persistSnapshotNow]);

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    latestDraftRef.current = {
      ...latestDraftRef.current,
      title: nextTitle,
    };
    scheduleAutosave();
  };

  const handleDateChange = (nextDate: string) => {
    if (!nextDate) return;
    setCustomEntryDate(nextDate);
    latestDraftRef.current = {
      ...latestDraftRef.current,
      entryDate: nextDate,
    };
    scheduleAutosave();
  };

  const handleLocationChange = (nextLocation: string) => {
    setLocationName(nextLocation);
    latestDraftRef.current = {
      ...latestDraftRef.current,
      locationName: nextLocation,
    };
    scheduleAutosave();
  };

  const handleAddTag = (rawValue: string) => {
    const cleaned = normalizeTagName(rawValue);

    if (!cleaned || cleaned.length > 60) return;
    if (tags.includes(cleaned) || tags.length >= 20) {
      setTagInput("");
      return;
    }

    const nextTags = [...tags, cleaned];
    setTags(nextTags);
    setTagInput("");
    latestDraftRef.current = {
      ...latestDraftRef.current,
      tags: nextTags,
    };
    scheduleAutosave();
  };

  const tagSuggestions = React.useMemo(() => {
    const existingSet = new Set(tags.map(normalizeTagName));
    const q = normalizeTagName(tagInput);
    return catalogTags
      .filter((t) => !existingSet.has(t.name_lower))
      .filter((t) => !q || t.name_lower.includes(q))
      .slice(0, 6);
  }, [catalogTags, tags, tagInput]);

  const handleRemoveTag = (tagToRemove: string) => {
    const nextTags = tags.filter((tag) => tag !== tagToRemove);
    setTags(nextTags);
    latestDraftRef.current = {
      ...latestDraftRef.current,
      tags: nextTags,
    };
    scheduleAutosave();
  };

  const handleFilesSelected = async (files: File[]) => {
    setImageError(null);
    const remainingSlots = MAX_ATTACHMENTS_PER_ENTRY - attachments.length;

    if (remainingSlots <= 0) {
      setImageError(
        `You can attach up to ${MAX_ATTACHMENTS_PER_ENTRY} photos per entry. Remove one to add another.`
      );
      return;
    }

    const filesToProcess = files.slice(0, remainingSlots);
    const skippedCount = files.length - filesToProcess.length;

    setIsUploadingImage(true);
    const errors: string[] = [];

    try {
      // Ensure entry record exists in IndexedDB before adding attachments
      if (!persistedRef.current || dirtyRef.current) {
        const saved = await persistSnapshotNow(true);
        if (!saved) {
          throw new Error(
            "Could not save the entry locally before attaching photos."
          );
        }
      }

      for (const file of filesToProcess) {
        try {
          const processed = await processImageForLocalStorage(file);
          const created = await addAttachmentToEntry(
            ensureEntryId(),
            processed
          );
          if (!liveAttachments) {
            setLocalAttachments((prev) => [...prev, created]);
          }
          if (isMountedRef.current) {
            setSaveStatus("saved_locally");
          }
        } catch (fileErr) {
          errors.push(
            fileErr instanceof Error
              ? fileErr.message
              : `Could not attach ${file.name}.`
          );
        }
      }

      if (skippedCount > 0) {
        errors.push(
          `Only ${MAX_ATTACHMENTS_PER_ENTRY} photos are allowed per entry (${skippedCount} extra ${skippedCount === 1 ? "file was" : "files were"} skipped).`
        );
      }

      if (errors.length > 0 && isMountedRef.current) {
        setImageError(errors.join(" "));
      }
    } catch (err) {
      if (isMountedRef.current) {
        setImageError(
          err instanceof Error
            ? err.message
            : "Could not attach selected photos."
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsUploadingImage(false);
      }
    }
  };

  const handleRemoveAttachment = async (attachmentId: string) => {
    setImageError(null);
    try {
      await removeAttachmentById(attachmentId);
      if (!liveAttachments) {
        setLocalAttachments((prev) =>
          prev.filter((item) => item.id !== attachmentId)
        );
      }
      if (isMountedRef.current) {
        setSaveStatus("saved_locally");
      }
    } catch (err) {
      if (isMountedRef.current) {
        setImageError(
          err instanceof Error
            ? err.message
            : "Could not remove that photo from local storage."
        );
      }
    }
  };

  const handleReorderAttachments = async (orderedIds: string[]) => {
    setImageError(null);
    const id = entryIdRef.current;
    if (!id) return;
    try {
      await reorderEntryAttachments(id, orderedIds);
      if (!liveAttachments) {
        setLocalAttachments((prev) => {
          const byId = new Map(prev.map((item) => [item.id, item]));
          return orderedIds
            .map((id, index) => {
              const found = byId.get(id);
              return found ? { ...found, sort_order: index } : null;
            })
            .filter((item): item is LocalEntryAttachment => item !== null);
        });
      }
    } catch (err) {
      if (isMountedRef.current) {
        setImageError(
          err instanceof Error
            ? err.message
            : "Could not reorder attached photos."
        );
      }
    }
  };

  const handleRetryAttachmentUpload = async (attachmentId: string) => {
    setImageError(null);
    try {
      await retryAttachmentUpload(attachmentId);
    } catch (err) {
      if (isMountedRef.current) {
        setImageError(
          err instanceof Error
            ? err.message
            : "Could not queue photo upload retry."
        );
      }
    }
  };

  const handleDeleteEntry = async () => {
    if (isReadOnlyRef.current) return;
    setIsDeleting(true);
    setDeleteError(null);
    isDeletedRef.current = true;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    try {
      await saveQueueRef.current;
      if (persistedRef.current && entryIdRef.current) {
        await deleteEntryAndAttachments(entryIdRef.current);
      }
      router.push("/journal");
    } catch (err) {
      isDeletedRef.current = false;
      setIsDeleting(false);
      setDeleteError(
        err instanceof Error
          ? err.message
          : "Could not delete this entry from local storage."
      );
    }
  };

  const handleBackNavigation = async (
    event: React.MouseEvent<HTMLAnchorElement>
  ) => {
    if (dirtyRef.current && !isDeletedRef.current) {
      event.preventDefault();
      await persistSnapshotNow();
      router.push(backHref);
    }
  };

  const handleDestinationChange = (destination: VisibilityDestination) => {
    if (isReadOnly) return;
    setVisibility(destination.visibility);
    setTimelineId(destination.timelineId);
    setTimelineName(destination.timelineName);
    latestDraftRef.current = {
      ...latestDraftRef.current,
      visibility: destination.visibility,
      timelineId: destination.timelineId,
      timelineName: destination.timelineName,
    };
    scheduleAutosave();
  };

  return (
    <div className="mx-auto flex w-full max-w-[740px] flex-col gap-5">
      {/* Top quiet navigation & status bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          render={<Link href={backHref} onClick={handleBackNavigation} />}
          nativeButton={false}
          variant="ghost"
          size="sm"
          className="-ml-2 text-text-secondary"
        >
          <ArrowLeft data-icon="inline-start" />
          <span>{backLabel}</span>
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          <VisibilitySelector
            visibility={visibility}
            timelineId={timelineId}
            timelineName={timelineName ?? initialEntry?.timeline_name}
            writableTimelines={writableTimelines}
            disabled={isDeleting || isReadOnly}
            onChangeDestination={handleDestinationChange}
          />

          {!isReadOnly && (
            <SaveIndicator
              status={saveStatus}
              errorMessage={saveError}
              onRetry={() => void persistSnapshotNow(true)}
            />
          )}

          {isPersisted && initialEntry?.sync_state && (
            <SyncStatus
              status={
                sync && !sync.isOnline && initialEntry.sync_state !== "synced"
                  ? "offline"
                  : initialEntry.sync_state
              }
            />
          )}

          {isPersisted && !isReadOnly && (
            <DeleteEntryDialog
              entryTitle={title}
              attachmentCount={attachments.length}
              isDeleting={isDeleting}
              onConfirmDelete={handleDeleteEntry}
            />
          )}
        </div>
      </div>

      {isReadOnly && readOnlyReason && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[10px] border border-border bg-secondary/50 px-4 py-3 text-sm text-text-secondary"
        >
          <Eye
            className="mt-0.5 size-4 shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-0.5">
            <p className="font-medium text-foreground">Read-only entry</p>
            <p className="text-xs leading-relaxed">{readOnlyReason}</p>
          </div>
        </div>
      )}

      {initialEntry?.id &&
        sync?.conflicts.some((c) => c.entry_id === initialEntry.id) && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-status-pending/30 bg-status-pending-soft px-4 py-3 text-sm text-foreground"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-status-pending"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5">
                <p className="font-medium text-foreground">
                  This entry changed on another device
                </p>
                <p className="text-xs leading-relaxed text-text-secondary">
                  Both your local copy and the cloud copy have been preserved.
                  Compare versions to choose what to keep.
                </p>
              </div>
            </div>

            <Button
              type="button"
              size="sm"
              onClick={() => sync.openConflictDialog(initialEntry.id)}
            >
              Compare &amp; resolve
            </Button>
          </div>
        )}

      {saveError && saveStatus === "save_failed" && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-status-failed-soft px-4 py-3 text-sm text-status-failed"
        >
          <strong className="font-medium">Local save failed:</strong>{" "}
          {saveError}. Your text is still in the editor — use Retry to save it
          again.
        </div>
      )}

      {deleteError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-status-failed-soft px-4 py-3 text-sm text-status-failed"
        >
          {deleteError}
        </div>
      )}

      {/* Main editorial paper surface */}
      <div className="flex flex-col gap-5 rounded-[10px] border border-border bg-surface p-5 sm:p-8 lg:p-10">
        {/* Date, optional location & word count row */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-text-secondary">
          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="journal-entry-date"
              className="inline-flex items-center gap-2 font-medium text-text-secondary"
            >
              <Calendar
                className="size-3.5 shrink-0 text-text-muted"
                aria-hidden="true"
              />
              <span className="sr-only">Entry date</span>
              <input
                id="journal-entry-date"
                type="date"
                value={entryDate}
                disabled={isReadOnly}
                onChange={(event) => handleDateChange(event.target.value)}
                onBlur={flushIfDirty}
                className="min-h-9 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[13px] font-medium text-text-secondary transition-colors hover:border-border hover:bg-secondary/50 focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-ring/35 disabled:pointer-events-none disabled:opacity-75"
              />
            </label>

            <label
              htmlFor="journal-entry-location"
              className="inline-flex items-center gap-1.5 text-text-secondary"
            >
              <MapPin
                className="size-3.5 shrink-0 text-text-muted"
                aria-hidden="true"
              />
              <span className="sr-only">Location</span>
              <input
                id="journal-entry-location"
                type="text"
                value={locationName}
                disabled={isReadOnly}
                onChange={(event) => handleLocationChange(event.target.value)}
                onBlur={flushIfDirty}
                placeholder={isReadOnly ? "No location" : "Add location…"}
                maxLength={200}
                className="min-h-9 w-36 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[13px] text-text-secondary placeholder:text-text-muted transition-colors hover:border-border hover:bg-secondary/50 focus:w-48 focus:border-primary focus:bg-surface focus:text-foreground focus:outline-none focus:ring-2 focus:ring-ring/35 disabled:pointer-events-none disabled:opacity-75 sm:w-44"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs text-text-muted">
            {visibility === "shared" && entryAuthorName && (
              <span
                aria-label={`Written by ${entryAuthorName}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-secondary/75 px-2.5 py-1 text-xs font-medium text-text-secondary"
              >
                <User className="size-3 shrink-0 text-text-muted" aria-hidden="true" />
                <span>
                  By {entryAuthorName}
                  {isAuthoredByCurrentUser ? " (You)" : ""}
                </span>
              </span>
            )}
            <span>
              {wordCount} {wordCount === 1 ? "word" : "words"}
            </span>
          </div>
        </div>

        {/* Minimal title input */}
        <EntryTitleInput
          value={title}
          onChange={handleTitleChange}
          onBlur={flushIfDirty}
          onEnterKey={() => editor?.commands.focus("start")}
          disabled={isReadOnly}
        />

        {/* Compact secondary formatting toolbar (hidden in read-only mode) */}
        {!isReadOnly && (
          <>
            <EditorToolbar
              editor={editor}
              attachmentCount={attachments.length}
              isUploadingImage={isUploadingImage}
              onTriggerImageUpload={() => fileInputRef.current?.click()}
            />

            <ImageUploader
              inputRef={fileInputRef}
              remainingSlots={MAX_ATTACHMENTS_PER_ENTRY - attachments.length}
              disabled={isUploadingImage || isDeleting}
              error={imageError}
              onDismissError={() => setImageError(null)}
              onFilesSelected={handleFilesSelected}
            />
          </>
        )}

        <Separator />

        {/* Distraction-free Tiptap rich-text writing area */}
        <div className="memora-editor">
          <EditorContent editor={editor} />
        </div>

        {/* Attached photographs */}
        {attachments.length > 0 && (
          <>
            <Separator />
            <EntryAttachments
              attachments={attachments}
              onRemove={handleRemoveAttachment}
              onReorder={handleReorderAttachments}
              onRetryUpload={handleRetryAttachmentUpload}
              disabled={isUploadingImage || isDeleting}
              readOnly={isReadOnly}
            />
          </>
        )}

        {/* Quiet optional tags row */}
        {(tags.length > 0 || !isReadOnly) && (
          <>
            <Separator />
            <div className="flex flex-wrap items-center gap-2">
              {tags.map((tag) => (
                <Badge
                  key={tag}
                  variant="secondary"
                  className={isReadOnly ? "gap-1" : "gap-1 pr-1"}
                >
                  <span>#{tag}</span>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      aria-label={`Remove tag ${tag}`}
                      className="inline-flex size-4 items-center justify-center rounded-sm text-text-muted hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  )}
                </Badge>
              ))}

              {!isReadOnly && tags.length < 20 && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    handleAddTag(tagInput);
                  }}
                  className="inline-flex items-center gap-1"
                >
                  <label htmlFor="entry-tag-input" className="sr-only">
                    Add tag
                  </label>
                  <input
                    id="entry-tag-input"
                    type="text"
                    value={tagInput}
                    onChange={(event) => setTagInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "," || event.key === "Enter") {
                        event.preventDefault();
                        handleAddTag(tagInput);
                      }
                    }}
                    placeholder="Add tag…"
                    maxLength={60}
                    className="h-8 w-28 rounded-md border border-transparent bg-transparent px-2 text-xs text-foreground placeholder:text-text-muted focus:border-border focus:bg-secondary/40 focus:outline-none"
                  />
                  {tagInput.trim().length > 0 && (
                    <button
                      type="submit"
                      aria-label="Add tag"
                      className="inline-flex size-7 items-center justify-center rounded-md border border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-foreground"
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </form>
              )}
            </div>

            {!isReadOnly && tagSuggestions.length > 0 && tags.length < 20 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-text-muted">
                  Existing tags:
                </span>
                {tagSuggestions.map((suggested) => (
                  <button
                    key={suggested.id}
                    type="button"
                    onClick={() => handleAddTag(suggested.name)}
                    className="inline-flex items-center rounded-md border border-border bg-secondary/50 px-2 py-0.5 text-[11px] font-medium text-text-secondary transition-colors hover:bg-accent hover:text-accent-foreground"
                  >
                    +#{suggested.name}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
