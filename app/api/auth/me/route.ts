import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";

export async function GET() {
  try {
    const account = await requireAuthenticatedAccount();
    return NextResponse.json(
      {
        user: {
          id: account.id,
          name: account.displayName,
          email: account.email,
          image: account.avatarUrl,
        },
        personalTimelineId: account.personalTimelineId,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
