import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import {
  timelineIdParamSchema,
  validateWithSchema,
} from "@/lib/validation/index";
import { listTimelineMembers } from "@/lib/services/collaboration-service";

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

    const members = await listTimelineMembers(account.id, timelineId);

    return NextResponse.json(
      { members },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
