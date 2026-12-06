import { NextResponse } from "next/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, tags } from "@/lib/db/index";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import { createTagSchema, parseJsonBody } from "@/lib/validation/index";

export async function GET() {
  try {
    const account = await requireAuthenticatedAccount();

    const userTags = await db
      .select()
      .from(tags)
      .where(eq(tags.userId, account.id))
      .orderBy(asc(tags.name));

    return NextResponse.json(
      { tags: userTags },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const account = await requireAuthenticatedAccount();
    const payload = await parseJsonBody(request, createTagSchema);

    const now = new Date();
    const inserted = await db
      .insert(tags)
      .values({
        userId: account.id,
        name: payload.name,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted[0]) {
      return NextResponse.json(
        { tag: inserted[0], created: true },
        { status: 201, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [existing] = await db
      .select()
      .from(tags)
      .where(
        and(
          eq(tags.userId, account.id),
          sql`lower(${tags.name}) = ${payload.name}`
        )
      )
      .limit(1);

    return NextResponse.json(
      { tag: existing, created: false },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
