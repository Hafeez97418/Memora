import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";
import {
  db,
  entries,
  timelineInvitations,
  timelineMembers,
  timelines,
  users,
  type InvitationStatus,
  type MemoraPgDatabase,
  type TimelineRole,
} from "@/lib/db/index";
import {
  AuthorizationError,
  requireTimelineMemberForUser,
  requireTimelineRoleForUser,
} from "@/lib/auth/timeline-access";
import type {
  AssignableTimelineRole,
  CreateInvitationInput,
  CreateTimelineInput,
  UpdateTimelineInput,
} from "@/lib/validation/timelines";

export const INVITATION_TTL_DAYS = 7;

export type CollaborationStatusCode = 400 | 403 | 404 | 409 | 410;

export class CollaborationError extends Error {
  readonly statusCode: CollaborationStatusCode;
  readonly code: string;

  constructor(
    statusCode: CollaborationStatusCode,
    message: string,
    code?: string
  ) {
    super(message);
    this.name = "CollaborationError";
    this.statusCode = statusCode;
    this.code =
      code ??
      (statusCode === 409
        ? "CONFLICT"
        : statusCode === 410
          ? "INVITATION_UNAVAILABLE"
          : statusCode === 403
            ? "FORBIDDEN"
            : statusCode === 404
              ? "NOT_FOUND"
              : "BAD_REQUEST");
  }
}

export interface TimelineSummaryDto {
  id: string;
  ownerId: string;
  title: string;
  description: string | null;
  isPersonal: boolean;
  role: TimelineRole;
  memberCount: number;
  entryCount: number;
  joinedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface TimelineMemberDto {
  userId: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: TimelineRole;
  isOwner: boolean;
  joinedAt: string;
}

export interface TimelineInvitationDto {
  id: string;
  timelineId: string;
  timelineTitle: string;
  timelineDescription: string | null;
  inviterId: string;
  inviterName: string | null;
  inviterEmail: string;
  inviteeEmail: string;
  role: TimelineRole;
  status: InvitationStatus;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface CreatedInvitationDto extends TimelineInvitationDto {
  /** Direct in-app invitation acceptance path carrying the one-time raw token */
  invitePath: string;
  emailDeliveryConfigured: false;
}

export interface InvitationPreviewDto {
  id: string;
  timelineId: string;
  timelineTitle: string;
  timelineDescription: string | null;
  inviterName: string | null;
  inviterEmail: string;
  inviteeEmail: string;
  role: TimelineRole;
  status: InvitationStatus;
  expiresAt: string;
  emailMatches: boolean;
  canAccept: boolean;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function generateSecureInvitationToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInvitationToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function effectiveInvitationStatus(
  status: InvitationStatus,
  expiresAt: Date,
  now: Date
): InvitationStatus {
  if (status === "pending" && expiresAt <= now) {
    return "expired";
  }
  return status;
}

/**
 * Lists all active timelines (personal + shared) where `userId` has an active membership,
 * enforcing the personal-timeline owner privacy invariant and returning member/entry counts.
 */
export async function listUserTimelinesWithCounts(
  userId: string,
  database: MemoraPgDatabase = db
): Promise<TimelineSummaryDto[]> {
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
    .where(isNull(timelines.deletedAt))
    .orderBy(desc(timelines.isPersonal), desc(timelines.updatedAt));

  const authorized = rows.filter(
    (row) =>
      !row.timeline.isPersonal ||
      (row.timeline.ownerId === userId && row.membership.role === "owner")
  );

  if (authorized.length === 0) return [];

  const timelineIds = authorized.map((r) => r.timeline.id);
  const [memberCounts, entryCounts] = await Promise.all([
    database
      .select({
        timelineId: timelineMembers.timelineId,
        count: sql<number>`count(*)::int`,
      })
      .from(timelineMembers)
      .where(
        and(
          inArray(timelineMembers.timelineId, timelineIds),
          isNull(timelineMembers.deletedAt)
        )
      )
      .groupBy(timelineMembers.timelineId),
    database
      .select({
        timelineId: entries.timelineId,
        count: sql<number>`count(*)::int`,
      })
      .from(entries)
      .where(
        and(
          inArray(entries.timelineId, timelineIds),
          isNull(entries.deletedAt)
        )
      )
      .groupBy(entries.timelineId),
  ]);

  const memberCountMap = new Map(
    memberCounts.map((r) => [r.timelineId, Number(r.count)])
  );
  const entryCountMap = new Map(
    entryCounts.map((r) => [r.timelineId, Number(r.count)])
  );

  return authorized.map(({ timeline, membership }) => ({
    id: timeline.id,
    ownerId: timeline.ownerId,
    title: timeline.title,
    description: timeline.description ?? null,
    isPersonal: timeline.isPersonal,
    role: membership.role,
    memberCount: memberCountMap.get(timeline.id) ?? 1,
    entryCount: entryCountMap.get(timeline.id) ?? 0,
    joinedAt: membership.joinedAt.toISOString(),
    createdAt: timeline.createdAt.toISOString(),
    updatedAt: timeline.updatedAt.toISOString(),
  }));
}

/**
 * Transactionally creates a new shared timeline (`is_personal = false`) and assigns
 * the authenticated creator as its `owner`. Never modifies the user's personal timeline.
 */
export async function createSharedTimeline(
  userId: string,
  input: CreateTimelineInput,
  database: MemoraPgDatabase = db
): Promise<TimelineSummaryDto> {
  return database.transaction(async (tx) => {
    const now = new Date();
    const [timeline] = await tx
      .insert(timelines)
      .values({
        ownerId: userId,
        title: input.title,
        description: input.description ?? null,
        isPersonal: false,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const [membership] = await tx
      .insert(timelineMembers)
      .values({
        timelineId: timeline.id,
        userId,
        role: "owner",
        joinedAt: now,
      })
      .returning();

    return {
      id: timeline.id,
      ownerId: timeline.ownerId,
      title: timeline.title,
      description: timeline.description ?? null,
      isPersonal: timeline.isPersonal,
      role: membership.role,
      memberCount: 1,
      entryCount: 0,
      joinedAt: membership.joinedAt.toISOString(),
      createdAt: timeline.createdAt.toISOString(),
      updatedAt: timeline.updatedAt.toISOString(),
    };
  });
}

/**
 * Updates timeline title and optional description (owner-only).
 * Never alters `owner_id` or `is_personal`.
 */
export async function updateSharedTimeline(
  actorId: string,
  timelineId: string,
  input: UpdateTimelineInput,
  database: MemoraPgDatabase = db
): Promise<TimelineSummaryDto> {
  const { timeline, membership } = await requireTimelineRoleForUser(
    timelineId,
    ["owner"],
    actorId,
    database
  );

  const [updated] = await database
    .update(timelines)
    .set({
      title: input.title,
      description:
        input.description !== undefined
          ? input.description
          : timeline.description,
      updatedAt: new Date(),
    })
    .where(eq(timelines.id, timeline.id))
    .returning();

  const summaries = await listUserTimelinesWithCounts(actorId, database);
  const found = summaries.find((s) => s.id === updated.id);
  if (found) return found;

  return {
    id: updated.id,
    ownerId: updated.ownerId,
    title: updated.title,
    description: updated.description ?? null,
    isPersonal: updated.isPersonal,
    role: membership.role,
    memberCount: 1,
    entryCount: 0,
    joinedAt: membership.joinedAt.toISOString(),
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

/**
 * Owner-only soft deletion of a shared timeline.
 * Strictly forbids deleting a personal timeline, and revokes all pending invitations.
 */
export async function deleteSharedTimeline(
  actorId: string,
  timelineId: string,
  database: MemoraPgDatabase = db
): Promise<{ timelineId: string; deletedAt: string }> {
  const { timeline } = await requireTimelineRoleForUser(
    timelineId,
    ["owner"],
    actorId,
    database
  );

  if (timeline.isPersonal) {
    throw new CollaborationError(
      403,
      "Your personal timeline cannot be deleted."
    );
  }

  const now = new Date();
  await database.transaction(async (tx) => {
    await tx
      .update(timelines)
      .set({ deletedAt: now, updatedAt: now })
      .where(eq(timelines.id, timeline.id));

    await tx
      .update(timelineInvitations)
      .set({ status: "revoked", revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(timelineInvitations.timelineId, timeline.id),
          eq(timelineInvitations.status, "pending")
        )
      );
  });

  return { timelineId: timeline.id, deletedAt: now.toISOString() };
}

/**
 * Lists all active members of a timeline (accessible to any active timeline member).
 */
export async function listTimelineMembers(
  actorId: string,
  timelineId: string,
  database: MemoraPgDatabase = db
): Promise<TimelineMemberDto[]> {
  const { timeline } = await requireTimelineMemberForUser(
    timelineId,
    actorId,
    database
  );

  const rows = await database
    .select({
      member: timelineMembers,
      user: users,
    })
    .from(timelineMembers)
    .innerJoin(users, eq(users.id, timelineMembers.userId))
    .where(
      and(
        eq(timelineMembers.timelineId, timeline.id),
        isNull(timelineMembers.deletedAt)
      )
    );

  return rows
    .map(({ member, user }) => ({
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      role: member.role,
      isOwner: user.id === timeline.ownerId && member.role === "owner",
      joinedAt: member.joinedAt.toISOString(),
    }))
    .sort((a, b) => {
      if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
      return a.joinedAt.localeCompare(b.joinedAt);
    });
}

/**
 * Owner-only role change (`contributor` <-> `viewer`).
 * Protects against self-demotion and personal timeline tampering.
 */
export async function changeTimelineMemberRole(
  actorId: string,
  timelineId: string,
  targetUserId: string,
  nextRole: AssignableTimelineRole,
  database: MemoraPgDatabase = db
): Promise<TimelineMemberDto> {
  const { timeline } = await requireTimelineRoleForUser(
    timelineId,
    ["owner"],
    actorId,
    database
  );

  if (timeline.isPersonal) {
    throw new CollaborationError(
      403,
      "Personal timelines are strictly owner-only."
    );
  }

  if (targetUserId === actorId || targetUserId === timeline.ownerId) {
    throw new CollaborationError(
      400,
      "The timeline owner cannot be demoted through member management."
    );
  }

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(timelineMembers)
      .where(
        and(
          eq(timelineMembers.timelineId, timeline.id),
          eq(timelineMembers.userId, targetUserId),
          isNull(timelineMembers.deletedAt)
        )
      )
      .limit(1);

    if (!existing) {
      throw new CollaborationError(404, "Member not found on this timeline.");
    }

    const [updated] = await tx
      .update(timelineMembers)
      .set({ role: nextRole })
      .where(eq(timelineMembers.id, existing.id))
      .returning();

    const [targetUser] = await tx
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    return {
      userId: targetUserId,
      email: targetUser?.email ?? "",
      displayName: targetUser?.displayName ?? null,
      avatarUrl: targetUser?.avatarUrl ?? null,
      role: updated.role,
      isOwner: false,
      joinedAt: updated.joinedAt.toISOString(),
    };
  });
}

/**
 * Owner-only member removal (soft-deletes membership; preserves entries).
 * Protects against removing the owner.
 */
export async function removeTimelineMember(
  actorId: string,
  timelineId: string,
  targetUserId: string,
  database: MemoraPgDatabase = db
): Promise<{ timelineId: string; userId: string; removedAt: string }> {
  const { timeline } = await requireTimelineRoleForUser(
    timelineId,
    ["owner"],
    actorId,
    database
  );

  if (timeline.isPersonal) {
    throw new CollaborationError(
      403,
      "Personal timelines are strictly owner-only."
    );
  }

  if (targetUserId === actorId || targetUserId === timeline.ownerId) {
    throw new CollaborationError(
      400,
      "The timeline owner cannot be removed from their own timeline."
    );
  }

  const now = new Date();
  await database.transaction(async (tx) => {
    const updated = await tx
      .update(timelineMembers)
      .set({ deletedAt: now })
      .where(
        and(
          eq(timelineMembers.timelineId, timeline.id),
          eq(timelineMembers.userId, targetUserId),
          isNull(timelineMembers.deletedAt)
        )
      )
      .returning({ id: timelineMembers.id });

    if (updated.length === 0) {
      throw new CollaborationError(404, "Member not found on this timeline.");
    }
  });

  return {
    timelineId: timeline.id,
    userId: targetUserId,
    removedAt: now.toISOString(),
  };
}

/**
 * Owner-only invitation creation.
 * - Rejects personal timelines, self-invites, existing active members, and duplicate pending invites.
 * - Stores ONLY SHA-256 hash of a 32-byte cryptographically secure token.
 * - Never returns `tokenHash`.
 */
export async function createTimelineInvitation(
  actor: { id: string; email: string; displayName: string | null },
  timelineId: string,
  input: CreateInvitationInput,
  database: MemoraPgDatabase = db
): Promise<CreatedInvitationDto> {
  const { timeline } = await requireTimelineRoleForUser(
    timelineId,
    ["owner"],
    actor.id,
    database
  );

  if (timeline.isPersonal) {
    throw new CollaborationError(
      403,
      "Personal timelines cannot be shared. Create a shared timeline first."
    );
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  if (normalizedEmail === actor.email.trim().toLowerCase()) {
    throw new CollaborationError(
      400,
      "You cannot invite yourself to a timeline you already own."
    );
  }

  const rawToken = generateSecureInvitationToken();
  const tokenHash = hashInvitationToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000
  );

  const created = await database.transaction(async (tx) => {
    // Reject if the target email already belongs to an active member of this timeline
    const existingMember = await tx
      .select({ memberId: timelineMembers.id })
      .from(timelineMembers)
      .innerJoin(users, eq(users.id, timelineMembers.userId))
      .where(
        and(
          eq(timelineMembers.timelineId, timeline.id),
          isNull(timelineMembers.deletedAt),
          sql`lower(${users.email}) = ${normalizedEmail}`
        )
      )
      .limit(1);

    if (existingMember.length > 0) {
      throw new CollaborationError(
        409,
        "That user is already an active member of this timeline."
      );
    }

    // Auto-expire any stale pending invitation for this timeline+email before checking duplicates
    await tx
      .update(timelineInvitations)
      .set({ status: "expired", updatedAt: now })
      .where(
        and(
          eq(timelineInvitations.timelineId, timeline.id),
          sql`lower(${timelineInvitations.inviteeEmail}) = ${normalizedEmail}`,
          eq(timelineInvitations.status, "pending"),
          lte(timelineInvitations.expiresAt, now)
        )
      );

    // Reject duplicate active pending invitation
    const existingPending = await tx
      .select({ id: timelineInvitations.id })
      .from(timelineInvitations)
      .where(
        and(
          eq(timelineInvitations.timelineId, timeline.id),
          sql`lower(${timelineInvitations.inviteeEmail}) = ${normalizedEmail}`,
          eq(timelineInvitations.status, "pending")
        )
      )
      .limit(1);

    if (existingPending.length > 0) {
      throw new CollaborationError(
        409,
        "An active pending invitation already exists for this email address."
      );
    }

    const [inserted] = await tx
      .insert(timelineInvitations)
      .values({
        timelineId: timeline.id,
        inviterId: actor.id,
        inviteeEmail: normalizedEmail,
        role: input.role,
        tokenHash,
        status: "pending",
        expiresAt,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return inserted;
  });

  return {
    id: created.id,
    timelineId: timeline.id,
    timelineTitle: timeline.title,
    timelineDescription: timeline.description ?? null,
    inviterId: actor.id,
    inviterName: actor.displayName,
    inviterEmail: actor.email,
    inviteeEmail: created.inviteeEmail,
    role: created.role,
    status: created.status,
    expiresAt: created.expiresAt.toISOString(),
    acceptedAt: null,
    revokedAt: null,
    createdAt: created.createdAt.toISOString(),
    invitePath: `/invitations/${rawToken}`,
    emailDeliveryConfigured: false,
  };
}

/**
 * Owner-only list of invitations for a shared timeline (never exposes `tokenHash`).
 */
export async function listTimelineInvitationsForOwner(
  actorId: string,
  timelineId: string,
  database: MemoraPgDatabase = db
): Promise<TimelineInvitationDto[]> {
  const { timeline } = await requireTimelineRoleForUser(
    timelineId,
    ["owner"],
    actorId,
    database
  );

  const now = new Date();
  const rows = await database
    .select({
      inv: timelineInvitations,
      inviter: users,
    })
    .from(timelineInvitations)
    .innerJoin(users, eq(users.id, timelineInvitations.inviterId))
    .where(eq(timelineInvitations.timelineId, timeline.id))
    .orderBy(desc(timelineInvitations.createdAt));

  return rows.map(({ inv, inviter }) => ({
    id: inv.id,
    timelineId: timeline.id,
    timelineTitle: timeline.title,
    timelineDescription: timeline.description ?? null,
    inviterId: inv.inviterId,
    inviterName: inviter.displayName,
    inviterEmail: inviter.email,
    inviteeEmail: inv.inviteeEmail,
    role: inv.role,
    status: effectiveInvitationStatus(inv.status, inv.expiresAt, now),
    expiresAt: inv.expiresAt.toISOString(),
    acceptedAt: inv.acceptedAt ? inv.acceptedAt.toISOString() : null,
    revokedAt: inv.revokedAt ? inv.revokedAt.toISOString() : null,
    createdAt: inv.createdAt.toISOString(),
  }));
}

/**
 * Owner-only revocation of a pending invitation.
 */
export async function revokeTimelineInvitation(
  actorId: string,
  timelineId: string,
  invitationId: string,
  database: MemoraPgDatabase = db
): Promise<{ invitationId: string; status: "revoked"; revokedAt: string }> {
  const { timeline } = await requireTimelineRoleForUser(
    timelineId,
    ["owner"],
    actorId,
    database
  );

  const now = new Date();
  const [updated] = await database
    .update(timelineInvitations)
    .set({
      status: "revoked",
      revokedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(timelineInvitations.id, invitationId),
        eq(timelineInvitations.timelineId, timeline.id),
        eq(timelineInvitations.status, "pending")
      )
    )
    .returning();

  if (!updated) {
    throw new CollaborationError(
      404,
      "Pending invitation not found for this timeline."
    );
  }

  return {
    invitationId: updated.id,
    status: "revoked",
    revokedAt: now.toISOString(),
  };
}

/**
 * Lists all active pending, unexpired invitations addressed to the authenticated user's email.
 */
export async function listPendingInvitationsForInvitee(
  userEmail: string,
  database: MemoraPgDatabase = db
): Promise<TimelineInvitationDto[]> {
  const normalized = userEmail.trim().toLowerCase();
  const now = new Date();

  const rows = await database
    .select({
      inv: timelineInvitations,
      timeline: timelines,
      inviter: users,
    })
    .from(timelineInvitations)
    .innerJoin(
      timelines,
      and(
        eq(timelines.id, timelineInvitations.timelineId),
        isNull(timelines.deletedAt)
      )
    )
    .innerJoin(users, eq(users.id, timelineInvitations.inviterId))
    .where(
      and(
        sql`lower(${timelineInvitations.inviteeEmail}) = ${normalized}`,
        eq(timelineInvitations.status, "pending"),
        gt(timelineInvitations.expiresAt, now)
      )
    )
    .orderBy(desc(timelineInvitations.createdAt));

  return rows.map(({ inv, timeline, inviter }) => ({
    id: inv.id,
    timelineId: timeline.id,
    timelineTitle: timeline.title,
    timelineDescription: timeline.description ?? null,
    inviterId: inv.inviterId,
    inviterName: inviter.displayName,
    inviterEmail: inviter.email,
    inviteeEmail: inv.inviteeEmail,
    role: inv.role,
    status: inv.status,
    expiresAt: inv.expiresAt.toISOString(),
    acceptedAt: null,
    revokedAt: null,
    createdAt: inv.createdAt.toISOString(),
  }));
}

async function lookupInvitationByTokenOrId(
  tokenOrId: string,
  database: MemoraPgDatabase
) {
  const tokenHash = hashInvitationToken(tokenOrId);
  const byToken = await database
    .select({
      inv: timelineInvitations,
      timeline: timelines,
      inviter: users,
    })
    .from(timelineInvitations)
    .innerJoin(timelines, eq(timelines.id, timelineInvitations.timelineId))
    .innerJoin(users, eq(users.id, timelineInvitations.inviterId))
    .where(eq(timelineInvitations.tokenHash, tokenHash))
    .limit(1);

  if (byToken[0]) return byToken[0];

  if (UUID_REGEX.test(tokenOrId)) {
    const byId = await database
      .select({
        inv: timelineInvitations,
        timeline: timelines,
        inviter: users,
      })
      .from(timelineInvitations)
      .innerJoin(timelines, eq(timelines.id, timelineInvitations.timelineId))
      .innerJoin(users, eq(users.id, timelineInvitations.inviterId))
      .where(eq(timelineInvitations.id, tokenOrId))
      .limit(1);
    return byId[0] ?? null;
  }

  return null;
}

/**
 * Returns non-sensitive invitation metadata for the `/invitations/[token]` page.
 * Never returns `tokenHash` or any journal entries.
 */
export async function getInvitationPreviewByToken(
  tokenOrId: string,
  viewerEmail: string,
  database: MemoraPgDatabase = db
): Promise<InvitationPreviewDto> {
  const match = await lookupInvitationByTokenOrId(tokenOrId, database);
  if (!match || match.timeline.deletedAt !== null) {
    throw new CollaborationError(404, "Invitation not found.");
  }

  const now = new Date();
  const status = effectiveInvitationStatus(
    match.inv.status,
    match.inv.expiresAt,
    now
  );
  const emailMatches =
    match.inv.inviteeEmail.trim().toLowerCase() ===
    viewerEmail.trim().toLowerCase();

  return {
    id: match.inv.id,
    timelineId: match.timeline.id,
    timelineTitle: match.timeline.title,
    timelineDescription: match.timeline.description ?? null,
    inviterName: match.inviter.displayName,
    inviterEmail: match.inviter.email,
    inviteeEmail: match.inv.inviteeEmail,
    role: match.inv.role,
    status,
    expiresAt: match.inv.expiresAt.toISOString(),
    emailMatches,
    canAccept: status === "pending" && emailMatches,
  };
}

/**
 * Atomically accepts a pending invitation for the authenticated invitee.
 *
 * Security & Concurrency Guarantees:
 * - Verifies `actorEmail` matches `invitation.inviteeEmail` (403 on mismatch).
 * - Rejects revoked, declined, already accepted, or expired invitations (410).
 * - Uses conditional atomic `UPDATE ... WHERE status = 'pending' AND expires_at > now()`
 *   inside a transaction so concurrent acceptance attempts can NEVER reuse a token or
 *   create duplicate memberships.
 * - Assigns strictly `invitation.role` (invitee cannot escalate role).
 */
export async function acceptInvitation(
  params: {
    tokenOrId: string;
    actorId: string;
    actorEmail: string;
  },
  database: MemoraPgDatabase = db
): Promise<{
  timelineId: string;
  timelineTitle: string;
  role: TimelineRole;
  acceptedAt: string;
}> {
  const normalizedActorEmail = params.actorEmail.trim().toLowerCase();
  const now = new Date();

  return database.transaction(async (tx) => {
    const txDb = tx as unknown as MemoraPgDatabase;
    const match = await lookupInvitationByTokenOrId(params.tokenOrId, txDb);
    if (!match || match.timeline.deletedAt !== null || match.timeline.isPersonal) {
      throw new CollaborationError(404, "Invitation not found.");
    }

    const inv = match.inv;

    if (inv.inviteeEmail.trim().toLowerCase() !== normalizedActorEmail) {
      throw new AuthorizationError(
        403,
        "This invitation was issued to a different email address."
      );
    }

    if (inv.status === "revoked") {
      throw new CollaborationError(410, "This invitation has been revoked.");
    }
    if (inv.status === "declined") {
      throw new CollaborationError(410, "This invitation was already declined.");
    }
    if (inv.status === "accepted") {
      throw new CollaborationError(
        410,
        "This invitation has already been accepted."
      );
    }
    if (inv.status === "expired" || inv.expiresAt <= now) {
      if (inv.status === "pending") {
        await tx
          .update(timelineInvitations)
          .set({ status: "expired", updatedAt: now })
          .where(eq(timelineInvitations.id, inv.id));
      }
      throw new CollaborationError(410, "This invitation has expired.");
    }

    // Atomic conditional transition: guarantees only ONE concurrent request can claim the token
    const claimed = await tx
      .update(timelineInvitations)
      .set({
        status: "accepted",
        acceptedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(timelineInvitations.id, inv.id),
          eq(timelineInvitations.status, "pending"),
          gt(timelineInvitations.expiresAt, now)
        )
      )
      .returning();

    if (claimed.length === 0) {
      throw new CollaborationError(
        410,
        "This invitation is no longer available."
      );
    }

    // Create active membership using strictly the invitation's assigned role
    await tx
      .insert(timelineMembers)
      .values({
        timelineId: inv.timelineId,
        userId: params.actorId,
        role: inv.role,
        joinedAt: now,
      })
      .onConflictDoNothing();

    return {
      timelineId: match.timeline.id,
      timelineTitle: match.timeline.title,
      role: inv.role,
      acceptedAt: now.toISOString(),
    };
  });
}

/**
 * Allows the invited user to decline a pending invitation addressed to their email.
 */
export async function declineInvitation(
  params: {
    tokenOrId: string;
    actorEmail: string;
  },
  database: MemoraPgDatabase = db
): Promise<{ invitationId: string; status: "declined" }> {
  const normalizedActorEmail = params.actorEmail.trim().toLowerCase();
  const now = new Date();

  const match = await lookupInvitationByTokenOrId(params.tokenOrId, database);
  if (!match) {
    throw new CollaborationError(404, "Invitation not found.");
  }

  if (match.inv.inviteeEmail.trim().toLowerCase() !== normalizedActorEmail) {
    throw new AuthorizationError(
      403,
      "This invitation was issued to a different email address."
    );
  }

  const updated = await database
    .update(timelineInvitations)
    .set({ status: "declined", updatedAt: now })
    .where(
      and(
        eq(timelineInvitations.id, match.inv.id),
        eq(timelineInvitations.status, "pending")
      )
    )
    .returning();

  if (updated.length === 0) {
    throw new CollaborationError(410, "This invitation is no longer pending.");
  }

  return { invitationId: match.inv.id, status: "declined" };
}
