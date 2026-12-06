import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import { parseSearchParams } from "@/lib/validation/common";
import { syncPullQuerySchema } from "@/lib/validation/sync";
import { processSyncPull } from "@/lib/sync/server/pull-service";

export async function GET(request: Request) {
  try {
    const account = await requireAuthenticatedAccount();
    const query = parseSearchParams(
      new URL(request.url).searchParams,
      syncPullQuerySchema
    );

    const response = await processSyncPull(
      {
        id: account.id,
        personalTimelineId: account.personalTimelineId,
      },
      query
    );

    return NextResponse.json(response, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
