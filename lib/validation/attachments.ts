import { z } from "zod";
import { uuidSchema } from "./common";

const ALLOWED_ATTACHMENT_MIME_TYPES = [
  "image/webp",
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/avif",
] as const;

export const attachmentMimeTypeSchema = z.enum(ALLOWED_ATTACHMENT_MIME_TYPES);

/**
 * Validates cloud attachment metadata stored in PostgreSQL `entry_attachments`.
 * Never accepts raw image binaries or Base64 image blobs.
 */
export const attachmentMetadataSchema = z
  .object({
    id: uuidSchema.optional(),
    entryId: uuidSchema,
    cloudinaryPublicId: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional(),
    cloudinarySecureUrl: z
      .string()
      .trim()
      .url("Cloudinary URL must be a valid URL.")
      .refine(
        (val) => val.startsWith("https://"),
        "Cloudinary URL must use HTTPS."
      )
      .nullable()
      .optional(),
    mimeType: attachmentMimeTypeSchema,
    width: z
      .number()
      .int("Width must be an integer.")
      .min(1, "Width must be greater than 0.")
      .max(20_000, "Width exceeds maximum allowed dimension."),
    height: z
      .number()
      .int("Height must be an integer.")
      .min(1, "Height must be greater than 0.")
      .max(20_000, "Height exceeds maximum allowed dimension."),
    fileSizeBytes: z
      .number()
      .int("File size must be an integer.")
      .min(0, "File size cannot be negative.")
      .max(50 * 1024 * 1024, "File size exceeds 50 MB limit."),
    sortOrder: z
      .number()
      .int("Sort order must be an integer.")
      .min(0, "Sort order must be between 0 and 4.")
      .max(4, "At most 5 attachments (sort order 0–4) are allowed per entry.")
      .default(0),
  })
  .strict();

export type AttachmentMetadataInput = z.infer<typeof attachmentMetadataSchema>;

export const attachmentIdParamSchema = z.object({
  attachmentId: uuidSchema,
});
export type AttachmentIdParam = z.infer<typeof attachmentIdParamSchema>;
