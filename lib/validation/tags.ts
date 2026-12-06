import { z } from "zod";
import { uuidSchema } from "./common";

/**
 * Case-normalizes a user tag name consistently across creation, update, and lookup.
 */
export function normalizeTagName(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export const tagNameSchema = z
  .string()
  .transform(normalizeTagName)
  .pipe(
    z
      .string()
      .min(1, "Tag name is required.")
      .max(60, "Tag name must be at most 60 characters.")
  );

export const createTagSchema = z
  .object({
    name: tagNameSchema,
  })
  .strict();

export type CreateTagInput = z.infer<typeof createTagSchema>;

export const updateTagSchema = z
  .object({
    name: tagNameSchema,
  })
  .strict();

export type UpdateTagInput = z.infer<typeof updateTagSchema>;

export const tagIdParamSchema = z.object({
  tagId: uuidSchema,
});
export type TagIdParam = z.infer<typeof tagIdParamSchema>;

export const entryTagAssociationSchema = z
  .object({
    entryId: uuidSchema,
    tagId: uuidSchema,
  })
  .strict();

export type EntryTagAssociationInput = z.infer<
  typeof entryTagAssociationSchema
>;
