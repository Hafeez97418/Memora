import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import {
  createInvitationSchema,
  parseJsonBody,
  timelineIdParamSchema,
  validateWithSchema,
} from "@/lib/validation/index";
import {
  createTimelineInvitation,
  listTimelineInvitationsForOwner,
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

    const invitations = await listTimelineInvitationsForOwner(
      account.id,
      timelineId
    );

    return NextResponse.json(
      { invitations },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ timelineId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { timelineId } = validateWithSchema(
      timelineIdParamSchema,
      await context.params
    );
    const payload = await parseJsonBody(request, createInvitationSchema);

    const invitation = await createTimelineInvitation(
      {
        id: account.id,
        email: account.email,
        displayName: account.displayName,
      },
      timelineId,
      payload
    );

    return NextResponse.json(
      { invitation },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
