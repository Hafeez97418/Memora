import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
  requireTimelineMember,
} from "@/lib/auth/authorization";
import {
  parseJsonBody,
  timelineIdParamSchema,
  updateTimelineSchema,
  validateWithSchema,
} from "@/lib/validation/index";
import {
  deleteSharedTimeline,
  updateSharedTimeline,
} from "@/lib/services/collaboration-service";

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
          description: timeline.description ?? null,
          isPersonal: timeline.isPersonal,
          role: membership.role,
          createdAt: timeline.createdAt.toISOString(),
          updatedAt: timeline.updatedAt.toISOString(),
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

    const updated = await updateSharedTimeline(account.id, timelineId, payload);

    return NextResponse.json(
      { timeline: updated },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ timelineId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { timelineId } = validateWithSchema(
      timelineIdParamSchema,
      await context.params
    );

    const deleted = await deleteSharedTimeline(account.id, timelineId);

    return NextResponse.json(deleted, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
