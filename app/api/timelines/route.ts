import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import { createTimelineSchema, parseJsonBody } from "@/lib/validation/index";
import {
  createSharedTimeline,
  listUserTimelinesWithCounts,
} from "@/lib/services/collaboration-service";

export async function GET() {
  try {
    const account = await requireAuthenticatedAccount();
    const timelines = await listUserTimelinesWithCounts(account.id);

    return NextResponse.json(
      { timelines },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const account = await requireAuthenticatedAccount();
    const payload = await parseJsonBody(request, createTimelineSchema);
    const created = await createSharedTimeline(account.id, payload);

    return NextResponse.json(
      { timeline: created },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
