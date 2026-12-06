import type { LocalEntryAttachment } from "@/lib/types/journal";
import { ensureDatabaseOpen } from "./database";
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
  entryId: string
): Promise<LocalEntryAttachment[]> {
  const db = await ensureDatabaseOpen();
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
  input: AddAttachmentInput
): Promise<LocalEntryAttachment> {
  const db = await ensureDatabaseOpen();

  return db.transaction("rw", db.entries, db.attachments, async () => {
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
    const record: LocalEntryAttachment = {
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
      upload_state: "local_only",
      alt_text: input.alt_text ?? null,
    };

    await db.attachments.put(record);
    await db.entries.update(entryId, {
      updated_at: now,
      version: existingEntry.version + 1,
      sync_state: "saved_locally",
    });

    return record;
  });
}

export async function removeAttachmentById(
  attachmentId: string
): Promise<void> {
  const db = await ensureDatabaseOpen();

  await db.transaction("rw", db.entries, db.attachments, async () => {
    const target = await db.attachments.get(attachmentId);
    if (!target) return;

    const entryId = target.entry_id;
    await db.attachments.delete(attachmentId);

    // Re-normalize sort_order for remaining attachments
    const remaining = (
      await db.attachments.where("entry_id").equals(entryId).toArray()
    )
      .filter((item) => item.deleted_at === null)
      .sort((a, b) => a.sort_order - b.sort_order);

    await Promise.all(
      remaining.map((item, index) =>
        item.sort_order !== index
          ? db.attachments.update(item.id, { sort_order: index })
          : Promise.resolve(0)
      )
    );

    const parentEntry = await db.entries.get(entryId);
    if (parentEntry && parentEntry.deleted_at === null) {
      await db.entries.update(entryId, {
        updated_at: new Date().toISOString(),
        version: parentEntry.version + 1,
        sync_state: "saved_locally",
      });
    }
  });
}

export async function reorderEntryAttachments(
  entryId: string,
  orderedIds: string[]
): Promise<void> {
  const db = await ensureDatabaseOpen();

  await db.transaction("rw", db.entries, db.attachments, async () => {
    await Promise.all(
      orderedIds.map((id, index) =>
        db.attachments.update(id, { sort_order: index })
      )
    );

    const parentEntry = await db.entries.get(entryId);
    if (parentEntry && parentEntry.deleted_at === null) {
      await db.entries.update(entryId, {
        updated_at: new Date().toISOString(),
        version: parentEntry.version + 1,
        sync_state: "saved_locally",
      });
    }
  });
}
