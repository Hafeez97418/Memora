import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import {
  db,
  entries,
  timelineMembers,
  timelines,
  type DbEntry,
  type DbTimeline,
  type DbTimelineMember,
  type MemoraPgDatabase,
  type TimelineRole,
} from "@/lib/db/index";

export interface TimelineMembershipContext {
  timeline: DbTimeline;
  membership: DbTimelineMember;
}

export interface EntryAccessContext {
  entry: DbEntry;
  timeline: DbTimeline;
  membership: DbTimelineMember;
}

export type AuthorizationStatusCode = 401 | 403 | 404;

export class AuthorizationError extends Error {
  readonly statusCode: AuthorizationStatusCode;
  readonly code: "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND";

  constructor(
    statusCode: AuthorizationStatusCode,
    message: string,
    code?: "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND"
  ) {
    super(message);
    this.name = "AuthorizationError";
    this.statusCode = statusCode;
    this.code =
      code ??
      (statusCode === 401
        ? "UNAUTHENTICATED"
        : statusCode === 403
          ? "FORBIDDEN"
          : "NOT_FOUND");
  }
}

/**
 * Looks up an active timeline and the given user's active membership.
 * Enforces:
 * - Timeline must exist and not be soft-deleted (`deleted_at IS NULL`).
 * - Membership must exist and not be revoked (`deleted_at IS NULL`).
 * - Personal timelines (`is_personal = true`) are strictly restricted to their owner.
 */
export async function getTimelineMembership(
  timelineId: string,
  userId: string,
  database: MemoraPgDatabase = db
): Promise<TimelineMembershipContext | null> {
  const rows = await database
    .select({
      timeline: timelines,
      membership: timelineMembers,
    })
    .from(timelines)
    .innerJoin(
      timelineMembers,
      and(
        eq(timelineMembers.timelineId, timelines.id),
        eq(timelineMembers.userId, userId),
        isNull(timelineMembers.deletedAt)
      )
    )
    .where(and(eq(timelines.id, timelineId), isNull(timelines.deletedAt)))
    .limit(1);

  const match = rows[0];
  if (!match) {
    return null;
  }

  // Personal timeline privacy invariant: never accessible to anyone except its owner
  if (
    match.timeline.isPersonal &&
    (match.timeline.ownerId !== userId || match.membership.role !== "owner")
  ) {
    return null;
  }

  return match;
}

export async function requireTimelineMemberForUser(
  timelineId: string,
  userId: string,
  database: MemoraPgDatabase = db
): Promise<TimelineMembershipContext & { userId: string }> {
  const context = await getTimelineMembership(timelineId, userId, database);
  if (!context) {
    throw new AuthorizationError(404, "Timeline not found.");
  }
  return { ...context, userId };
}

export async function requireTimelineRoleForUser(
  timelineId: string,
  allowedRoles: readonly TimelineRole[],
  userId: string,
  database: MemoraPgDatabase = db
): Promise<TimelineMembershipContext & { userId: string }> {
  const context = await requireTimelineMemberForUser(
    timelineId,
    userId,
    database
  );
  if (!allowedRoles.includes(context.membership.role)) {
    throw new AuthorizationError(
      403,
      "You do not have permission to perform this action on this timeline."
    );
  }
  return context;
}

export async function canViewTimeline(
  timelineId: string,
  userId: string,
  database: MemoraPgDatabase = db
): Promise<boolean> {
  const membership = await getTimelineMembership(timelineId, userId, database);
  return membership !== null;
}

export async function canCreateEntry(
  timelineId: string,
  userId: string,
  database: MemoraPgDatabase = db
): Promise<boolean> {
  const context = await getTimelineMembership(timelineId, userId, database);
  if (!context) return false;
  return (
    context.membership.role === "owner" ||
    context.membership.role === "contributor"
  );
}

export async function canManageTimeline(
  timelineId: string,
  userId: string,
  database: MemoraPgDatabase = db
): Promise<boolean> {
  const context = await getTimelineMembership(timelineId, userId, database);
  if (!context) return false;
  return context.membership.role === "owner";
}

async function getEntryWithMembership(
  entryId: string,
  userId: string,
  database: MemoraPgDatabase = db
): Promise<EntryAccessContext | null> {
  const rows = await database
    .select({
      entry: entries,
      timeline: timelines,
      membership: timelineMembers,
    })
    .from(entries)
    .innerJoin(
      timelines,
      and(eq(timelines.id, entries.timelineId), isNull(timelines.deletedAt))
    )
    .innerJoin(
      timelineMembers,
      and(
        eq(timelineMembers.timelineId, timelines.id),
        eq(timelineMembers.userId, userId),
        isNull(timelineMembers.deletedAt)
      )
    )
    .where(and(eq(entries.id, entryId), isNull(entries.deletedAt)))
    .limit(1);

  const match = rows[0];
  if (!match) return null;

  if (
    match.timeline.isPersonal &&
    (match.timeline.ownerId !== userId || match.membership.role !== "owner")
  ) {
    return null;
  }

  return match;
}

/**
 * Checks whether `userId` may edit the given active entry:
 * - Owner: can edit entries on their timeline.
 * - Contributor: can edit ONLY their own entries (`entry.authorId === userId`).
 * - Viewer / revoked / non-member: denied.
 */
export async function canEditEntry(
  entryId: string,
  userId: string,
  database: MemoraPgDatabase = db
): Promise<boolean> {
  const context = await getEntryWithMembership(entryId, userId, database);
  if (!context) return false;

  if (context.membership.role === "owner") {
    return true;
  }
  if (context.membership.role === "contributor") {
    return context.entry.authorId === userId;
  }
  return false;
}

export async function canDeleteEntry(
  entryId: string,
  userId: string,
  database: MemoraPgDatabase = db
): Promise<boolean> {
  return canEditEntry(entryId, userId, database);
}

export async function requireEntryAccessForUser(
  entryId: string,
  action: "view" | "edit" | "delete",
  userId: string,
  database: MemoraPgDatabase = db
): Promise<EntryAccessContext & { userId: string }> {
  const context = await getEntryWithMembership(entryId, userId, database);
  if (!context) {
    throw new AuthorizationError(404, "Entry not found.");
  }

  if (action === "view") {
    return { ...context, userId };
  }

  const allowed =
    context.membership.role === "owner" ||
    (context.membership.role === "contributor" &&
      context.entry.authorId === userId);

  if (!allowed) {
    throw new AuthorizationError(
      403,
      "You do not have permission to modify this entry."
    );
  }

  return { ...context, userId };
}
