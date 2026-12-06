import { z } from "zod";
import { timelineRoleSchema, uuidSchema } from "./common";

export const timelineTitleSchema = z
  .string()
  .trim()
  .min(1, "Timeline title is required.")
  .max(120, "Timeline title must be at most 120 characters.");

/**
 * Validates timeline creation payload.
 * Owner identity is always derived from the Auth.js session; `is_personal`
 * cannot be set by client payloads.
 */
export const createTimelineSchema = z
  .object({
    title: timelineTitleSchema,
  })
  .strict();

export type CreateTimelineInput = z.infer<typeof createTimelineSchema>;

/**
 * Validates timeline updates.
 * Strictly rejects attempts to mutate `is_personal` or `owner_id`.
 */
export const updateTimelineSchema = z
  .object({
    title: timelineTitleSchema,
  })
  .strict();

export type UpdateTimelineInput = z.infer<typeof updateTimelineSchema>;

export const timelineIdParamSchema = z.object({
  timelineId: uuidSchema,
});
export type TimelineIdParam = z.infer<typeof timelineIdParamSchema>;

export const timelineMembershipInputSchema = z
  .object({
    timelineId: uuidSchema,
    userId: uuidSchema,
    role: timelineRoleSchema,
  })
  .strict();

export type TimelineMembershipInput = z.infer<
  typeof timelineMembershipInputSchema
>;

export const updateTimelineMemberRoleSchema = z
  .object({
    role: timelineRoleSchema,
  })
  .strict();

export type UpdateTimelineMemberRoleInput = z.infer<
  typeof updateTimelineMemberRoleSchema
>;
