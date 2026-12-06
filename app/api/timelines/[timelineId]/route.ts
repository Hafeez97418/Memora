import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, timelines } from "@/lib/db/index";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
  requireTimelineMember,
  requireTimelineRole,
} from "@/lib/auth/authorization";
import {
  parseJsonBody,
  timelineIdParamSchema,
  updateTimelineSchema,
  validateWithSchema,
} from "@/lib/validation/index";

export async function GET(
  _request: Request,
  context: { params: Promise<{ timelineId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { timelineId } = validateWithSchema(
      timelineIdParamSchema,
      await context.params
    );

    const { timeline, membership } = await requireTimelineMember(
      timelineId,
      account.id
    );

    return NextResponse.json(
      {
        timeline: {
          id: timeline.id,
          ownerId: timeline.ownerId,
          title: timeline.title,
          isPersonal: timeline.isPersonal,
          role: membership.role,
          createdAt: timeline.createdAt,
          updatedAt: timeline.updatedAt,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ timelineId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { timelineId } = validateWithSchema(
      timelineIdParamSchema,
      await context.params
    );
    const payload = await parseJsonBody(request, updateTimelineSchema);

    const { timeline, membership } = await requireTimelineRole(
      timelineId,
      ["owner"],
      account.id
    );

    // Never allow `is_personal` or `owner_id` to be altered through an update
    const [updated] = await db
      .update(timelines)
      .set({
        title: payload.title,
        updatedAt: new Date(),
      })
      .where(eq(timelines.id, timeline.id))
      .returning();

    return NextResponse.json(
      {
        timeline: {
          id: updated.id,
          ownerId: updated.ownerId,
          title: updated.title,
          isPersonal: updated.isPersonal,
          role: membership.role,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
