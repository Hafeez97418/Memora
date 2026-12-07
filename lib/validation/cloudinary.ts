import { z } from "zod";
import { uuidSchema } from "./common";
import { attachmentMimeTypeSchema } from "./attachments";

export const CLOUDINARY_SIGN_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Validates requests to `POST /api/v1/cloudinary/sign`.
 * Strictly rejects unknown keys (including client-provided folders or publicIds),
 * unsupported MIME types, malformed UUIDs, and oversized files.
 */
export const cloudinarySignRequestSchema = z
  .object({
    entryId: uuidSchema,
    attachmentId: uuidSchema,
    mimeType: attachmentMimeTypeSchema,
    fileSizeBytes: z
      .number()
      .int("File size must be an integer number of bytes.")
      .min(1, "File size must be at least 1 byte.")
      .max(
        CLOUDINARY_SIGN_MAX_FILE_BYTES,
        "Compressed image exceeds the 10 MB upload limit."
      ),
    width: z
      .number()
      .int("Width must be an integer.")
      .min(1)
      .max(20_000)
      .optional(),
    height: z
      .number()
      .int("Height must be an integer.")
      .min(1)
      .max(20_000)
      .optional(),
  })
  .strict();

export type CloudinarySignRequestInput = z.infer<
  typeof cloudinarySignRequestSchema
>;
