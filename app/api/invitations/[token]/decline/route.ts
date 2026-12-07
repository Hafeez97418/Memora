import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import {
  invitationTokenParamSchema,
  validateWithSchema,
} from "@/lib/validation/index";
import { declineInvitation } from "@/lib/services/collaboration-service";

export async function POST(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { token } = validateWithSchema(
      invitationTokenParamSchema,
      await context.params
    );

    const declined = await declineInvitation({
      tokenOrId: token,
      actorEmail: account.email,
    });

    return NextResponse.json(declined, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
