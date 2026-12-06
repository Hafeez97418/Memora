import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";
import {
  db,
  timelineMembers,
  timelines,
  users,
  type DbTimeline,
  type DbTimelineMember,
  type DbUser,
  type MemoraPgDatabase,
} from "@/lib/db/index";

export const DEFAULT_PERSONAL_TIMELINE_TITLE = "My Journal";

export interface UpsertMemoraUserInput {
  email: string;
  displayName?: string | null;
  avatarUrl?: string | null;
}

export interface PersonalTimelineResult {
  timeline: DbTimeline;
  membership: DbTimelineMember;
}

/**
 * Upserts a Memora PostgreSQL user keyed by normalized lowercase email.
 * Safe under concurrent first-login requests.
 */
export async function upsertMemoraUser(
  input: UpsertMemoraUserInput,
  database: MemoraPgDatabase = db
): Promise<DbUser> {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!normalizedEmail) {
    throw new Error("A verified email address is required to initialize a user.");
  }

  const now = new Date();
  const displayName = input.displayName?.trim() || null;
  const avatarUrl = input.avatarUrl?.trim() || null;

  // Attempt atomic insert; on unique email conflict, reconcile profile metadata
  const inserted = await database
    .insert(users)
    .values({
      email: normalizedEmail,
      displayName,
      avatarUrl,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning();

  if (inserted[0]) {
    return inserted[0];
  }

  const [existing] = await database
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizedEmail}`)
    .limit(1);

  if (!existing) {
    throw new Error("Failed to resolve user record after upsert.");
  }

  const needsProfileRefresh =
    (displayName !== null && displayName !== existing.displayName) ||
    (avatarUrl !== null && avatarUrl !== existing.avatarUrl);

  if (!needsProfileRefresh) {
    return existing;
  }

  const [updated] = await database
    .update(users)
    .set({
      displayName: displayName ?? existing.displayName,
      avatarUrl: avatarUrl ?? existing.avatarUrl,
      updatedAt: now,
    })
    .where(eq(users.id, existing.id))
    .returning();

  return updated ?? existing;
}

/**
 * Ensures an authenticated user has exactly one active personal timeline
 * (`is_personal = true`) and an active `owner` membership in `timeline_members`.
 *
 * Uses a PostgreSQL transaction combined with partial unique indexes
 * (`timelines_one_active_personal_per_owner_uidx` and
 * `timeline_members_active_unique_uidx`) so repeated or concurrent calls are
 * strictly idempotent and race-condition safe.
 */
export async function ensurePersonalTimeline(
  userId: string,
  database: MemoraPgDatabase = db
): Promise<PersonalTimelineResult> {
  return database.transaction(async (tx) => {
    const now = new Date();

    // Try inserting the personal timeline; partial unique index prevents duplicates on races
    const insertedTimelines = await tx
      .insert(timelines)
      .values({
        ownerId: userId,
        title: DEFAULT_PERSONAL_TIMELINE_TITLE,
        isPersonal: true,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    let personalTimeline = insertedTimelines[0];

    if (!personalTimeline) {
      const [existingTimeline] = await tx
        .select()
        .from(timelines)
        .where(
          and(
            eq(timelines.ownerId, userId),
            eq(timelines.isPersonal, true),
            isNull(timelines.deletedAt)
          )
        )
        .limit(1);

      if (!existingTimeline) {
        throw new Error("Could not initialize or locate personal timeline.");
      }
      personalTimeline = existingTimeline;
    }

    // Ensure the owner has an active `owner` membership row in the same transaction
    const insertedMembers = await tx
      .insert(timelineMembers)
      .values({
        timelineId: personalTimeline.id,
        userId,
        role: "owner",
        joinedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    let ownerMembership = insertedMembers[0];

    if (!ownerMembership) {
      const [existingMembership] = await tx
        .select()
        .from(timelineMembers)
        .where(
          and(
            eq(timelineMembers.timelineId, personalTimeline.id),
            eq(timelineMembers.userId, userId),
            isNull(timelineMembers.deletedAt)
          )
        )
        .limit(1);

      if (!existingMembership) {
        throw new Error(
          "Could not initialize or locate personal timeline owner membership."
        );
      }

      if (existingMembership.role !== "owner") {
        const [repaired] = await tx
          .update(timelineMembers)
          .set({ role: "owner" })
          .where(eq(timelineMembers.id, existingMembership.id))
          .returning();
        ownerMembership = repaired ?? existingMembership;
      } else {
        ownerMembership = existingMembership;
      }
    }

    return {
      timeline: personalTimeline,
      membership: ownerMembership,
    };
  });
}

/**
 * Convenience helper combining user upsert and idempotent personal timeline setup
 * for an authenticated Auth.js account.
 */
export async function ensureUserAndPersonalTimeline(
  input: UpsertMemoraUserInput,
  database: MemoraPgDatabase = db
): Promise<{
  user: DbUser;
  personalTimeline: DbTimeline;
  membership: DbTimelineMember;
}> {
  const user = await upsertMemoraUser(input, database);
  const { timeline, membership } = await ensurePersonalTimeline(
    user.id,
    database
  );
  return {
    user,
    personalTimeline: timeline,
    membership,
  };
}
