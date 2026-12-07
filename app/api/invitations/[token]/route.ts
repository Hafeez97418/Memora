import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import {
  invitationTokenParamSchema,
  validateWithSchema,
} from "@/lib/validation/index";
import { getInvitationPreviewByToken } from "@/lib/services/collaboration-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { token } = validateWithSchema(
      invitationTokenParamSchema,
      await context.params
    );

    const invitation = await getInvitationPreviewByToken(token, account.email);

    return NextResponse.json(
      { invitation },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
