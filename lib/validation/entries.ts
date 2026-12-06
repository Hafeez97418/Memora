import { z } from "zod";
import {
  isoDateSchema,
  latitudeSchema,
  longitudeSchema,
  paginationQuerySchema,
  uuidSchema,
} from "./common";

const locationNameSchema = z
  .string()
  .trim()
  .max(200, "Location name must be at most 200 characters.")
  .nullable()
  .optional();

function validateCoordinatePair(
  data: { latitude?: number | null; longitude?: number | null },
  ctx: z.RefinementCtx
) {
  const hasLat = data.latitude !== undefined && data.latitude !== null;
  const hasLng = data.longitude !== undefined && data.longitude !== null;
  if (hasLat !== hasLng) {
    ctx.addIssue({
      code: "custom",
      path: [hasLat ? "longitude" : "latitude"],
      message: "Latitude and longitude must both be provided together.",
    });
  }
}

export const entryLocationSchema = z
  .object({
    locationName: locationNameSchema,
    latitude: latitudeSchema.nullable().optional(),
    longitude: longitudeSchema.nullable().optional(),
  })
  .superRefine(validateCoordinatePair);

export type EntryLocationInput = z.infer<typeof entryLocationSchema>;

/**
 * Validates new entry payloads.
 * Author identity is always derived from the verified server session.
 */
export const createEntrySchema = z
  .object({
    id: uuidSchema.optional(),
    title: z
      .string()
      .trim()
      .max(300, "Entry title must be at most 300 characters.")
      .default(""),
    bodyMarkdown: z
      .string()
      .max(200_000, "Entry body exceeds maximum allowed length.")
      .default(""),
    entryDate: isoDateSchema,
    locationName: locationNameSchema,
    latitude: latitudeSchema.nullable().optional(),
    longitude: longitudeSchema.nullable().optional(),
    tagIds: z.array(uuidSchema).max(20, "At most 20 tags per entry.").optional(),
  })
  .strict()
  .superRefine(validateCoordinatePair);

export type CreateEntryPayload = z.infer<typeof createEntrySchema>;

/**
 * Validates partial entry updates.
 * Strictly rejects client-provided `authorId`, `userId`, or `timelineId`.
 */
export const updateEntrySchema = z
  .object({
    title: z
      .string()
      .trim()
      .max(300, "Entry title must be at most 300 characters.")
      .optional(),
    bodyMarkdown: z
      .string()
      .max(200_000, "Entry body exceeds maximum allowed length.")
      .optional(),
    entryDate: isoDateSchema.optional(),
    locationName: locationNameSchema,
    latitude: latitudeSchema.nullable().optional(),
    longitude: longitudeSchema.nullable().optional(),
    expectedVersion: z.number().int().min(1).optional(),
    tagIds: z.array(uuidSchema).max(20, "At most 20 tags per entry.").optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    validateCoordinatePair(data, ctx);

    const hasMutation =
      data.title !== undefined ||
      data.bodyMarkdown !== undefined ||
      data.entryDate !== undefined ||
      data.locationName !== undefined ||
      data.latitude !== undefined ||
      data.longitude !== undefined ||
      data.tagIds !== undefined;

    if (!hasMutation) {
      ctx.addIssue({
        code: "custom",
        path: [],
        message: "At least one entry field must be provided for update.",
      });
    }
  });

export type UpdateEntryPayload = z.infer<typeof updateEntrySchema>;

export const entryIdParamSchema = z.object({
  entryId: uuidSchema,
});
export type EntryIdParam = z.infer<typeof entryIdParamSchema>;

export const listEntriesQuerySchema = paginationQuerySchema.extend({
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
  tagId: uuidSchema.optional(),
});
export type ListEntriesQuery = z.infer<typeof listEntriesQuerySchema>;
