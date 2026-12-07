import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import { listPendingInvitationsForInvitee } from "@/lib/services/collaboration-service";

export async function GET() {
  try {
    const account = await requireAuthenticatedAccount();
    const invitations = await listPendingInvitationsForInvitee(account.email);

    return NextResponse.json(
      { invitations },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
