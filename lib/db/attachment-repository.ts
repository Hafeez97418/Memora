import type { LocalEntryAttachment } from "@/lib/types/journal";
import {
  enqueueAttachmentMutationInTx,
  notifyLocalMutation,
} from "@/lib/sync/mutation-queue";
import { ensureDatabaseOpen, type MemoraDatabase } from "./database";
import { generateClientUuid } from "./entry-repository";
import { MAX_ATTACHMENTS_PER_ENTRY } from "./schema";

export interface AddAttachmentInput {
  local_blob: Blob;
  local_thumb_data_url: string;
  mime_type: string;
  width: number;
  height: number;
  file_size_bytes: number;
  alt_text?: string | null;
}

export async function listAttachmentsByEntry(
  entryId: string,
  database?: MemoraDatabase
): Promise<LocalEntryAttachment[]> {
  const db = database ?? (await ensureDatabaseOpen());
  const rows = await db.attachments
    .where("entry_id")
    .equals(entryId)
    .toArray();

  return rows
    .filter((item) => item.deleted_at === null)
    .sort((a, b) => a.sort_order - b.sort_order);
}

export async function addAttachmentToEntry(
  entryId: string,
  input: AddAttachmentInput,
  database?: MemoraDatabase
): Promise<LocalEntryAttachment> {
  const db = database ?? (await ensureDatabaseOpen());

  const record = await db.transaction(
    "rw",
    [db.entries, db.attachments, db.sync_mutations],
    async () => {
      const existingEntry = await db.entries.get(entryId);
      if (!existingEntry || existingEntry.deleted_at !== null) {
        throw new Error(
          "Entry must be saved locally before attaching photos."
        );
      }

      const currentAttachments = (
        await db.attachments.where("entry_id").equals(entryId).toArray()
      )
        .filter((item) => item.deleted_at === null)
        .sort((a, b) => a.sort_order - b.sort_order);

      if (currentAttachments.length >= MAX_ATTACHMENTS_PER_ENTRY) {
        throw new Error(
          `Each journal entry can include at most ${MAX_ATTACHMENTS_PER_ENTRY} photos.`
        );
      }

      const now = new Date().toISOString();
      const nextAttachment: LocalEntryAttachment = {
        id: generateClientUuid(),
        entry_id: entryId,
        local_blob: input.local_blob,
        local_thumb_data_url: input.local_thumb_data_url,
        mime_type: input.mime_type,
        width: input.width,
        height: input.height,
        file_size_bytes: input.file_size_bytes,
        sort_order: currentAttachments.length,
        created_at: now,
        deleted_at: null,
        cloudinary_public_id: null,
        cloudinary_url: null,
        upload_state: "pending_upload",
        upload_attempts: 0,
        upload_next_retry_at: null,
        upload_error: null,
        uploaded_at: null,
        server_synced: false,
        alt_text: input.alt_text ?? null,
      };

      await db.attachments.put(nextAttachment);
      await db.entries.update(entryId, {
        updated_at: now,
        version: existingEntry.version + 1,
        sync_state:
          existingEntry.server_version != null
            ? "pending_sync"
            : "saved_locally",
      });
      await enqueueAttachmentMutationInTx(db.sync_mutations, {
        attachment: nextAttachment,
        operation: "create",
      });

      return nextAttachment;
    }
  );

  notifyLocalMutation();
  return record;
}

export async function removeAttachmentById(
  attachmentId: string,
  database?: MemoraDatabase
): Promise<void> {
  const db = database ?? (await ensureDatabaseOpen());
  const now = new Date().toISOString();

  await db.transaction(
    "rw",
    [db.entries, db.attachments, db.sync_mutations],
    async () => {
      const target = await db.attachments.get(attachmentId);
      if (!target) return;

      const entryId = target.entry_id;
      const enqueued = await enqueueAttachmentMutationInTx(db.sync_mutations, {
        attachment: { ...target, deleted_at: now },
        operation: "delete",
      });

      if (enqueued === null) {
        await db.attachments.delete(attachmentId);
      } else {
        await db.attachments.update(attachmentId, { deleted_at: now });
      }

      // Re-normalize sort_order for remaining active attachments
      const remaining = (
        await db.attachments.where("entry_id").equals(entryId).toArray()
      )
        .filter((item) => item.deleted_at === null)
        .sort((a, b) => a.sort_order - b.sort_order);

      for (let index = 0; index < remaining.length; index += 1) {
        const item = remaining[index];
        if (item.sort_order !== index) {
          const updatedAtt = { ...item, sort_order: index };
          await db.attachments.put(updatedAtt);
          await enqueueAttachmentMutationInTx(db.sync_mutations, {
            attachment: updatedAtt,
            operation: updatedAtt.server_synced ? "update" : "create",
          });
        }
      }

      const parentEntry = await db.entries.get(entryId);
      if (parentEntry && parentEntry.deleted_at === null) {
        await db.entries.update(entryId, {
          updated_at: now,
          version: parentEntry.version + 1,
          sync_state:
            parentEntry.server_version != null
              ? "pending_sync"
              : "saved_locally",
        });
      }
    }
  );

  notifyLocalMutation();
}

export async function reorderEntryAttachments(
  entryId: string,
  orderedIds: string[],
  database?: MemoraDatabase
): Promise<void> {
  const db = database ?? (await ensureDatabaseOpen());
  const now = new Date().toISOString();

  await db.transaction(
    "rw",
    [db.entries, db.attachments, db.sync_mutations],
    async () => {
      for (let index = 0; index < orderedIds.length; index += 1) {
        const id = orderedIds[index];
        const existing = await db.attachments.get(id);
        if (existing && existing.deleted_at === null && existing.sort_order !== index) {
          const updated = { ...existing, sort_order: index };
          await db.attachments.put(updated);
          await enqueueAttachmentMutationInTx(db.sync_mutations, {
            attachment: updated,
            operation: updated.server_synced ? "update" : "create",
          });
        }
      }

      const parentEntry = await db.entries.get(entryId);
      if (parentEntry && parentEntry.deleted_at === null) {
        await db.entries.update(entryId, {
          updated_at: now,
          version: parentEntry.version + 1,
          sync_state:
            parentEntry.server_version != null
              ? "pending_sync"
              : "saved_locally",
        });
      }
    }
  );

  notifyLocalMutation();
}

/**
 * Resets a failed attachment upload back to `pending_upload` and triggers
 * the background sync/upload coordinator for manual retry.
 */
export async function retryAttachmentUpload(
  attachmentId: string,
  database?: MemoraDatabase
): Promise<boolean> {
  const db = database ?? (await ensureDatabaseOpen());
  let updated = false;

  await db.transaction("rw", db.attachments, async () => {
    const existing = await db.attachments.get(attachmentId);
    if (!existing || existing.deleted_at !== null) return;
    if (existing.cloudinary_url) return;
    const hasBlob =
      existing.local_blob instanceof Blob && existing.local_blob.size > 0;
    if (!hasBlob) return;

    await db.attachments.update(attachmentId, {
      upload_state: "pending_upload",
      upload_attempts: 0,
      upload_next_retry_at: null,
      upload_error: null,
    });
    updated = true;
  });

  if (updated) {
    notifyLocalMutation();
  }
  return updated;
}
