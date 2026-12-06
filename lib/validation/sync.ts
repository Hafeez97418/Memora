import { z } from "zod";
import {
  isoDateSchema,
  latitudeSchema,
  longitudeSchema,
  uuidSchema,
} from "./common";
import { attachmentMimeTypeSchema } from "./attachments";
import { normalizeTagName } from "./tags";

export const SYNC_MAX_PUSH_BATCH_SIZE = 50;
export const SYNC_DEFAULT_PULL_LIMIT = 50;
export const SYNC_MAX_PULL_LIMIT = 100;

export const syncEntityTypeSchema = z.enum(["entry", "attachment"]);
export type SyncEntityType = z.infer<typeof syncEntityTypeSchema>;

export const syncOperationSchema = z.enum(["create", "update", "delete"]);
export type SyncOperation = z.infer<typeof syncOperationSchema>;

const syncTagListSchema = z
  .array(
    z
      .string()
      .transform(normalizeTagName)
      .pipe(z.string().min(1).max(60))
  )
  .max(20, "At most 20 tags per entry.")
  .optional();

export const syncEntryPayloadSchema = z
  .object({
    timelineId: uuidSchema.nullable().optional(),
    title: z.string().trim().max(300).default(""),
    bodyMarkdown: z.string().max(200_000).default(""),
    entryDate: isoDateSchema,
    locationName: z.string().trim().max(200).nullable().optional(),
    latitude: latitudeSchema.nullable().optional(),
    longitude: longitudeSchema.nullable().optional(),
    tags: syncTagListSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasLat = data.latitude !== undefined && data.latitude !== null;
    const hasLng = data.longitude !== undefined && data.longitude !== null;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: "custom",
        path: [hasLat ? "longitude" : "latitude"],
        message: "Latitude and longitude must both be provided together.",
      });
    }
  });

export const syncEntryDeletePayloadSchema = z
  .object({
    timelineId: uuidSchema.nullable().optional(),
    deletedAt: z.string().datetime().optional(),
  })
  .strict();

export const syncAttachmentPayloadSchema = z
  .object({
    entryId: uuidSchema,
    cloudinaryPublicId: z.string().trim().min(1).max(300).nullable().optional(),
    cloudinarySecureUrl: z
      .string()
      .trim()
      .url()
      .refine((v) => v.startsWith("https://"), "Must be HTTPS.")
      .nullable()
      .optional(),
    mimeType: attachmentMimeTypeSchema,
    width: z.number().int().min(1).max(20_000),
    height: z.number().int().min(1).max(20_000),
    fileSizeBytes: z.number().int().min(0).max(50 * 1024 * 1024),
    sortOrder: z.number().int().min(0).max(4).default(0),
  })
  .strict();

export const syncAttachmentDeletePayloadSchema = z
  .object({
    entryId: uuidSchema,
    deletedAt: z.string().datetime().optional(),
  })
  .strict();

export const syncPushMutationSchema = z
  .object({
    id: uuidSchema,
    entityType: syncEntityTypeSchema,
    entityId: uuidSchema,
    operation: syncOperationSchema,
    baseVersion: z.number().int().min(1).nullable(),
    clientUpdatedAt: z.string().datetime(),
    payload: z.record(z.string(), z.unknown()),
  })
  .strict()
  .superRefine((mutation, ctx) => {
    const addSubIssues = (result: z.ZodSafeParseResult<unknown>) => {
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({
            code: "custom",
            path: ["payload", ...issue.path],
            message: issue.message,
          });
        }
      }
    };

    if (mutation.entityType === "entry") {
      if (mutation.operation === "delete") {
        addSubIssues(syncEntryDeletePayloadSchema.safeParse(mutation.payload));
      } else {
        addSubIssues(syncEntryPayloadSchema.safeParse(mutation.payload));
      }
    } else if (mutation.entityType === "attachment") {
      if (mutation.operation === "delete") {
        addSubIssues(
          syncAttachmentDeletePayloadSchema.safeParse(mutation.payload)
        );
      } else {
        addSubIssues(syncAttachmentPayloadSchema.safeParse(mutation.payload));
      }
    }
  });

export type SyncPushMutationInput = z.infer<typeof syncPushMutationSchema>;

export const syncPushRequestSchema = z
  .object({
    mutations: z
      .array(syncPushMutationSchema)
      .min(1, "At least one mutation is required.")
      .max(
        SYNC_MAX_PUSH_BATCH_SIZE,
        `Batch cannot exceed ${SYNC_MAX_PUSH_BATCH_SIZE} mutations.`
      ),
  })
  .strict();

export type SyncPushRequest = z.infer<typeof syncPushRequestSchema>;

export const syncPullQuerySchema = z.object({
  cursor: z.coerce
    .number()
    .int("Cursor must be an integer.")
    .min(0, "Cursor cannot be negative.")
    .default(0),
  limit: z.coerce
    .number()
    .int("Limit must be an integer.")
    .min(1, "Limit must be at least 1.")
    .max(SYNC_MAX_PULL_LIMIT, `Limit cannot exceed ${SYNC_MAX_PULL_LIMIT}.`)
    .default(SYNC_DEFAULT_PULL_LIMIT),
  timelineId: uuidSchema.optional(),
});

export type SyncPullQuery = z.infer<typeof syncPullQuerySchema>;
