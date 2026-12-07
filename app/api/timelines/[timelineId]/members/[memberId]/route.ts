import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import {
  parseJsonBody,
  timelineMemberParamSchema,
  updateTimelineMemberRoleSchema,
  validateWithSchema,
} from "@/lib/validation/index";
import {
  changeTimelineMemberRole,
  removeTimelineMember,
} from "@/lib/services/collaboration-service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ timelineId: string; memberId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { timelineId, memberId } = validateWithSchema(
      timelineMemberParamSchema,
      await context.params
    );
    const payload = await parseJsonBody(
      request,
      updateTimelineMemberRoleSchema
    );

    const member = await changeTimelineMemberRole(
      account.id,
      timelineId,
      memberId,
      payload.role
    );

    return NextResponse.json(
      { member },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ timelineId: string; memberId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { timelineId, memberId } = validateWithSchema(
      timelineMemberParamSchema,
      await context.params
    );

    const removed = await removeTimelineMember(account.id, timelineId, memberId);

    return NextResponse.json(removed, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
