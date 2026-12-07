import "server-only";

import { NextResponse } from "next/server";
import { db, type MemoraPgDatabase, type TimelineRole } from "@/lib/db/index";
import { auth } from "@/lib/auth/auth";
import { ensureUserAndPersonalTimeline } from "@/lib/services/personal-timeline";
import { CollaborationError } from "@/lib/services/collaboration-service";
import { ValidationError } from "@/lib/validation/common";
import {
  AuthorizationError,
  requireEntryAccessForUser,
  requireTimelineMemberForUser,
  requireTimelineRoleForUser,
  type EntryAccessContext,
  type TimelineMembershipContext,
} from "./timeline-access";

export {
  AuthorizationError,
  canCreateEntry,
  canDeleteEntry,
  canEditEntry,
  canManageTimeline,
  canViewTimeline,
  getTimelineMembership,
  requireEntryAccessForUser,
  requireTimelineMemberForUser,
  requireTimelineRoleForUser,
  type AuthorizationStatusCode,
  type EntryAccessContext,
  type TimelineMembershipContext,
} from "./timeline-access";

export interface AuthenticatedAccount {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  personalTimelineId: string;
}

/**
 * Resolves the verified Auth.js session on the server, ensures the user's
 * PostgreSQL profile and personal timeline exist, and returns the canonical
 * PostgreSQL UUID identity. Never trusts client-supplied user IDs.
 */
export async function getAuthenticatedUser(
  database: MemoraPgDatabase = db
): Promise<AuthenticatedAccount | null> {
  const session = await auth();
  const sessionUser = session?.user;

  if (!sessionUser?.email) {
    return null;
  }

  const { user, personalTimeline } = await ensureUserAndPersonalTimeline(
    {
      email: sessionUser.email,
      displayName: sessionUser.name ?? null,
      avatarUrl: sessionUser.image ?? null,
    },
    database
  );

  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    personalTimelineId: personalTimeline.id,
  };
}

/**
 * Requires an authenticated server-side Auth.js session. Throws 401 otherwise.
 */
export async function requireAuthenticatedAccount(
  database: MemoraPgDatabase = db
): Promise<AuthenticatedAccount> {
  const user = await getAuthenticatedUser(database);
  if (!user) {
    throw new AuthorizationError(401, "Authentication required.");
  }
  return user;
}

/**
 * Verifies the caller (or specified user) is an active member of an active timeline.
 */
export async function requireTimelineMember(
  timelineId: string,
  userId?: string,
  database: MemoraPgDatabase = db
): Promise<TimelineMembershipContext & { userId: string }> {
  const resolvedUserId =
    userId ?? (await requireAuthenticatedAccount(database)).id;

  return requireTimelineMemberForUser(timelineId, resolvedUserId, database);
}

/**
 * Verifies the caller has one of `allowedRoles` on an active timeline.
 */
export async function requireTimelineRole(
  timelineId: string,
  allowedRoles: readonly TimelineRole[],
  userId?: string,
  database: MemoraPgDatabase = db
): Promise<TimelineMembershipContext & { userId: string }> {
  const resolvedUserId =
    userId ?? (await requireAuthenticatedAccount(database)).id;

  return requireTimelineRoleForUser(
    timelineId,
    allowedRoles,
    resolvedUserId,
    database
  );
}

/**
 * Enforces read, edit, or delete access on an entry and returns its full context.
 */
export async function requireEntryAccess(
  entryId: string,
  action: "view" | "edit" | "delete",
  userId?: string,
  database: MemoraPgDatabase = db
): Promise<EntryAccessContext & { userId: string }> {
  const resolvedUserId =
    userId ?? (await requireAuthenticatedAccount(database)).id;

  return requireEntryAccessForUser(entryId, action, resolvedUserId, database);
}

/**
 * Converts validation and authorization errors into consistent, non-leaking JSON responses.
 */
export function apiErrorResponse(error: unknown): NextResponse {
  if (error instanceof ValidationError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          issues: error.issues,
        },
      },
      { status: error.statusCode, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (error instanceof AuthorizationError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.statusCode, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (error instanceof CollaborationError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.statusCode, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
      },
    },
    { status: 500, headers: { "Cache-Control": "no-store" } }
  );
}
