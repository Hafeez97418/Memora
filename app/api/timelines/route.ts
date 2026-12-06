import { NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, timelineMembers, timelines } from "@/lib/db/index";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import { createTimelineSchema, parseJsonBody } from "@/lib/validation/index";

export async function GET() {
  try {
    const account = await requireAuthenticatedAccount();

    const rows = await db
      .select({
        id: timelines.id,
        ownerId: timelines.ownerId,
        title: timelines.title,
        isPersonal: timelines.isPersonal,
        role: timelineMembers.role,
        joinedAt: timelineMembers.joinedAt,
        createdAt: timelines.createdAt,
        updatedAt: timelines.updatedAt,
      })
      .from(timelines)
      .innerJoin(
        timelineMembers,
        and(
          eq(timelineMembers.timelineId, timelines.id),
          eq(timelineMembers.userId, account.id),
          isNull(timelineMembers.deletedAt)
        )
      )
      .where(isNull(timelines.deletedAt))
      .orderBy(desc(timelines.isPersonal), desc(timelines.updatedAt));

    return NextResponse.json(
      { timelines: rows },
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

    const created = await db.transaction(async (tx) => {
      const now = new Date();
      const [timeline] = await tx
        .insert(timelines)
        .values({
          ownerId: account.id,
          title: payload.title,
          isPersonal: false,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const [membership] = await tx
        .insert(timelineMembers)
        .values({
          timelineId: timeline.id,
          userId: account.id,
          role: "owner",
          joinedAt: now,
        })
        .returning();

      return {
        id: timeline.id,
        ownerId: timeline.ownerId,
        title: timeline.title,
        isPersonal: timeline.isPersonal,
        role: membership.role,
        joinedAt: membership.joinedAt,
        createdAt: timeline.createdAt,
        updatedAt: timeline.updatedAt,
      };
    });

    return NextResponse.json(
      { timeline: created },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
