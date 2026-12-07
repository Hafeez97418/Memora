import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import {
  timelineInvitationParamSchema,
  validateWithSchema,
} from "@/lib/validation/index";
import { revokeTimelineInvitation } from "@/lib/services/collaboration-service";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ timelineId: string; invitationId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { timelineId, invitationId } = validateWithSchema(
      timelineInvitationParamSchema,
      await context.params
    );

    const revoked = await revokeTimelineInvitation(
      account.id,
      timelineId,
      invitationId
    );

    return NextResponse.json(revoked, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
