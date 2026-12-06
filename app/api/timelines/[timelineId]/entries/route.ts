import { NextResponse } from "next/server";
import { and, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db, entries, entryTags, tags } from "@/lib/db/index";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
  requireTimelineMember,
  requireTimelineRole,
} from "@/lib/auth/authorization";
import {
  createEntrySchema,
  listEntriesQuerySchema,
  parseJsonBody,
  parseSearchParams,
  timelineIdParamSchema,
  validateWithSchema,
  ValidationError,
} from "@/lib/validation/index";

export async function GET(
  request: Request,
  context: { params: Promise<{ timelineId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { timelineId } = validateWithSchema(
      timelineIdParamSchema,
      await context.params
    );
    const query = parseSearchParams(
      new URL(request.url).searchParams,
      listEntriesQuerySchema
    );

    await requireTimelineMember(timelineId, account.id);

    const conditions = [
      eq(entries.timelineId, timelineId),
      isNull(entries.deletedAt),
    ];

    if (query.fromDate) {
      conditions.push(gte(entries.entryDate, query.fromDate));
    }
    if (query.toDate) {
      conditions.push(lte(entries.entryDate, query.toDate));
    }

    const rows = await db
      .select()
      .from(entries)
      .where(and(...conditions))
      .orderBy(desc(entries.entryDate), desc(entries.updatedAt))
      .limit(query.limit)
      .offset(query.offset);

    return NextResponse.json(
      {
        entries: rows,
        pagination: {
          limit: query.limit,
          offset: query.offset,
          count: rows.length,
        },
      },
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
    const payload = await parseJsonBody(request, createEntrySchema);

    await requireTimelineRole(timelineId, ["owner", "contributor"], account.id);

    const createdEntry = await db.transaction(async (tx) => {
      const now = new Date();

      // Verify any supplied tag IDs belong to the authenticated user
      if (payload.tagIds && payload.tagIds.length > 0) {
        const uniqueTagIds = Array.from(new Set(payload.tagIds));
        const ownedTags = await tx
          .select({ id: tags.id })
          .from(tags)
          .where(
            and(eq(tags.userId, account.id), inArray(tags.id, uniqueTagIds))
          );

        if (ownedTags.length !== uniqueTagIds.length) {
          throw new ValidationError(
            "One or more tag IDs do not belong to your account.",
            [
              {
                path: "tagIds",
                message: "Invalid or inaccessible tag ID.",
                code: "invalid_tag_reference",
              },
            ]
          );
        }
      }

      const [entry] = await tx
        .insert(entries)
        .values({
          ...(payload.id ? { id: payload.id } : {}),
          timelineId,
          authorId: account.id,
          title: payload.title,
          bodyMarkdown: payload.bodyMarkdown,
          entryDate: payload.entryDate,
          locationName: payload.locationName ?? null,
          latitude:
            payload.latitude !== undefined && payload.latitude !== null
              ? payload.latitude.toFixed(6)
              : null,
          longitude:
            payload.longitude !== undefined && payload.longitude !== null
              ? payload.longitude.toFixed(6)
              : null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (payload.tagIds && payload.tagIds.length > 0) {
        const uniqueTagIds = Array.from(new Set(payload.tagIds));
        await tx
          .insert(entryTags)
          .values(
            uniqueTagIds.map((tagId) => ({
              entryId: entry.id,
              tagId,
              createdAt: now,
            }))
          )
          .onConflictDoNothing();
      }

      return entry;
    });

    return NextResponse.json(
      { entry: createdEntry },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
