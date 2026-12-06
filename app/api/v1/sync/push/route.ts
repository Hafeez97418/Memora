import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import { parseJsonBody } from "@/lib/validation/common";
import { syncPushRequestSchema } from "@/lib/validation/sync";
import { processSyncPushBatch } from "@/lib/sync/server/push-service";

export async function POST(request: Request) {
  try {
    const account = await requireAuthenticatedAccount();
    const body = await parseJsonBody(request, syncPushRequestSchema);

    const response = await processSyncPushBatch(
      {
        id: account.id,
        personalTimelineId: account.personalTimelineId,
      },
      body.mutations
    );

    return NextResponse.json(response, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
