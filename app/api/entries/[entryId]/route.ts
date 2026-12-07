import { NextResponse } from "next/server";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import {
  db,
  entries,
  entryAttachments,
  entryTags,
  tags,
  users,
} from "@/lib/db/index";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
  requireEntryAccess,
} from "@/lib/auth/authorization";
import {
  entryIdParamSchema,
  parseJsonBody,
  updateEntrySchema,
  validateWithSchema,
  ValidationError,
} from "@/lib/validation/index";

export async function GET(
  _request: Request,
  context: { params: Promise<{ entryId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { entryId } = validateWithSchema(
      entryIdParamSchema,
      await context.params
    );

    const { entry } = await requireEntryAccess(entryId, "view", account.id);

    const [attachments, userTags, authorRows] = await Promise.all([
      db
        .select()
        .from(entryAttachments)
        .where(
          and(
            eq(entryAttachments.entryId, entry.id),
            isNull(entryAttachments.deletedAt)
          )
        )
        .orderBy(asc(entryAttachments.sortOrder)),
      // Tags are strictly user-scoped even on shared timeline entries
      db
        .select({
          id: tags.id,
          name: tags.name,
        })
        .from(entryTags)
        .innerJoin(
          tags,
          and(eq(tags.id, entryTags.tagId), eq(tags.userId, account.id))
        )
        .where(eq(entryTags.entryId, entry.id)),
      db
        .select({
          displayName: users.displayName,
          email: users.email,
        })
        .from(users)
        .where(eq(users.id, entry.authorId))
        .limit(1),
    ]);

    const author = authorRows[0];
    const authorName =
      author?.displayName?.trim() || author?.email?.trim() || null;

    return NextResponse.json(
      { entry: { ...entry, authorName }, attachments, tags: userTags },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ entryId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { entryId } = validateWithSchema(
      entryIdParamSchema,
      await context.params
    );
    const payload = await parseJsonBody(request, updateEntrySchema);

    const { entry } = await requireEntryAccess(entryId, "edit", account.id);

    const updated = await db.transaction(async (tx) => {
      const now = new Date();

      if (payload.tagIds !== undefined) {
        const uniqueTagIds = Array.from(new Set(payload.tagIds));
        if (uniqueTagIds.length > 0) {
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

        // Replace only this user's tag associations on this entry
        const existingUserTagLinks = await tx
          .select({ tagId: entryTags.tagId })
          .from(entryTags)
          .innerJoin(
            tags,
            and(eq(tags.id, entryTags.tagId), eq(tags.userId, account.id))
          )
          .where(eq(entryTags.entryId, entry.id));

        if (existingUserTagLinks.length > 0) {
          await tx.delete(entryTags).where(
            and(
              eq(entryTags.entryId, entry.id),
              inArray(
                entryTags.tagId,
                existingUserTagLinks.map((t) => t.tagId)
              )
            )
          );
        }

        if (uniqueTagIds.length > 0) {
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
      }

      const [nextEntry] = await tx
        .update(entries)
        .set({
          ...(payload.title !== undefined ? { title: payload.title } : {}),
          ...(payload.bodyMarkdown !== undefined
            ? { bodyMarkdown: payload.bodyMarkdown }
            : {}),
          ...(payload.entryDate !== undefined
            ? { entryDate: payload.entryDate }
            : {}),
          ...(payload.locationName !== undefined
            ? { locationName: payload.locationName }
            : {}),
          ...(payload.latitude !== undefined
            ? {
                latitude:
                  payload.latitude !== null
                    ? payload.latitude.toFixed(6)
                    : null,
              }
            : {}),
          ...(payload.longitude !== undefined
            ? {
                longitude:
                  payload.longitude !== null
                    ? payload.longitude.toFixed(6)
                    : null,
              }
            : {}),
          version: entry.version + 1,
          updatedAt: now,
        })
        .where(eq(entries.id, entry.id))
        .returning();

      return nextEntry;
    });

    return NextResponse.json(
      { entry: updated },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ entryId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const { entryId } = validateWithSchema(
      entryIdParamSchema,
      await context.params
    );

    const { entry } = await requireEntryAccess(entryId, "delete", account.id);

    const deletedAt = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(entries)
        .set({
          deletedAt,
          updatedAt: deletedAt,
          version: entry.version + 1,
        })
        .where(eq(entries.id, entry.id));

      await tx
        .update(entryAttachments)
        .set({ deletedAt })
        .where(
          and(
            eq(entryAttachments.entryId, entry.id),
            isNull(entryAttachments.deletedAt)
          )
        );
    });

    return NextResponse.json(
      { deleted: true, id: entry.id },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
