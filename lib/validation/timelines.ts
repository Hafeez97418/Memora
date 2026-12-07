import { z } from "zod";
import { timelineRoleSchema, uuidSchema } from "./common";

export const timelineTitleSchema = z
  .string()
  .trim()
  .min(1, "Timeline title is required.")
  .max(120, "Timeline title must be at most 120 characters.");

export const timelineDescriptionSchema = z
  .string()
  .trim()
  .max(500, "Timeline description must be at most 500 characters.")
  .nullable()
  .optional();

/**
 * Assignable shared roles (invitations and ordinary role changes never assign `owner`).
 */
export const assignableTimelineRoleSchema = z.enum(["contributor", "viewer"]);
export type AssignableTimelineRole = z.infer<
  typeof assignableTimelineRoleSchema
>;

/**
 * Validates timeline creation payload.
 * Owner identity is always derived from the Auth.js session; `is_personal`
 * cannot be set by client payloads.
 */
export const createTimelineSchema = z
  .object({
    title: timelineTitleSchema,
    description: timelineDescriptionSchema,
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
    description: timelineDescriptionSchema,
  })
  .strict();

export type UpdateTimelineInput = z.infer<typeof updateTimelineSchema>;

export const timelineIdParamSchema = z.object({
  timelineId: uuidSchema,
});
export type TimelineIdParam = z.infer<typeof timelineIdParamSchema>;

export const timelineMemberParamSchema = z.object({
  timelineId: uuidSchema,
  memberId: uuidSchema,
});
export type TimelineMemberParam = z.infer<typeof timelineMemberParamSchema>;

export const timelineInvitationParamSchema = z.object({
  timelineId: uuidSchema,
  invitationId: uuidSchema,
});
export type TimelineInvitationParam = z.infer<
  typeof timelineInvitationParamSchema
>;

export const invitationTokenParamSchema = z.object({
  token: z
    .string()
    .trim()
    .min(16, "Invalid invitation token.")
    .max(128, "Invalid invitation token."),
});
export type InvitationTokenParam = z.infer<typeof invitationTokenParamSchema>;

export const createInvitationSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email("Please enter a valid email address.")
      .max(254, "Email address is too long.")
      .transform((val) => val.toLowerCase()),
    role: assignableTimelineRoleSchema,
  })
  .strict();

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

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
    role: assignableTimelineRoleSchema,
  })
  .strict();

export type UpdateTimelineMemberRoleInput = z.infer<
  typeof updateTimelineMemberRoleSchema
>;
