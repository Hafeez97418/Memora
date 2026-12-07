import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "@/lib/db/schema/index";
import {
  entries,
  entryAttachments,
  entryTags,
  syncChanges,
  syncMutationReceipts,
  tags,
  timelineInvitations,
  timelineMembers,
  timelines,
  users,
} from "@/lib/db/schema/index";
import {
  ensurePersonalTimeline,
  upsertMemoraUser,
} from "@/lib/services/personal-timeline";
import {
  AuthorizationError,
  canCreateEntry,
  canDeleteEntry,
  canEditEntry,
  canManageTimeline,
  canViewTimeline,
  requireEntryAccessForUser,
} from "@/lib/auth/timeline-access";
import {
  CollaborationError,
  acceptInvitation,
  changeTimelineMemberRole,
  createSharedTimeline,
  createTimelineInvitation,
  declineInvitation,
  deleteSharedTimeline,
  getInvitationPreviewByToken,
  hashInvitationToken,
  listPendingInvitationsForInvitee,
  listTimelineInvitationsForOwner,
  listTimelineMembers,
  listUserTimelinesWithCounts,
  removeTimelineMember,
  revokeTimelineInvitation,
  updateSharedTimeline,
} from "@/lib/services/collaboration-service";
import { processSyncPushBatch } from "@/lib/sync/server/push-service";
import { processSyncPull } from "@/lib/sync/server/pull-service";

const connectionString =
  process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL must be configured to run collaboration tests.");
}

const pool = new Pool({ connectionString });
const testDb = drizzle(pool, { schema });

const runId = crypto.randomUUID().slice(0, 8);
const ownerEmail = `phase9-owner-${runId}@test.memora.invalid`;
const contrib1Email = `phase9-contrib1-${runId}@test.memora.invalid`;
const contrib2Email = `phase9-contrib2-${runId}@test.memora.invalid`;
const viewerEmail = `phase9-viewer-${runId}@test.memora.invalid`;
const outsiderEmail = `phase9-outsider-${runId}@test.memora.invalid`;

let ownerId = "";
let ownerPersonalTimelineId = "";
let contrib1Id = "";
let contrib1PersonalTimelineId = "";
let contrib2Id = "";
let contrib2PersonalTimelineId = "";
let viewerId = "";
let viewerPersonalTimelineId = "";
let outsiderId = "";

let sharedTimelineId = "";
let ownerEntryId = "";
let contrib1EntryId = "";
let contrib2EntryId = "";

function extractRawToken(invitePath: string): string {
  const prefix = "/invitations/";
  assert.ok(invitePath.startsWith(prefix), `Unexpected invitePath: ${invitePath}`);
  return invitePath.slice(prefix.length);
}

describe("Phase 9 — Collaboration, Invitations, RBAC & Sync Enforcement", () => {
  before(async () => {
    const [owner, c1, c2, viewer, outsider] = await Promise.all([
      upsertMemoraUser({
        email: ownerEmail,
        displayName: "Phase 9 Owner",
      }),
      upsertMemoraUser({
        email: contrib1Email,
        displayName: "Phase 9 Contributor One",
      }),
      upsertMemoraUser({
        email: contrib2Email,
        displayName: "Phase 9 Contributor Two",
      }),
      upsertMemoraUser({
        email: viewerEmail,
        displayName: "Phase 9 Viewer",
      }),
      upsertMemoraUser({
        email: outsiderEmail,
        displayName: "Phase 9 Outsider",
      }),
    ]);

    ownerId = owner.id;
    contrib1Id = c1.id;
    contrib2Id = c2.id;
    viewerId = viewer.id;
    outsiderId = outsider.id;

    const [ownerPersonal, c1Personal, c2Personal, viewerPersonal] =
      await Promise.all([
        ensurePersonalTimeline(ownerId),
        ensurePersonalTimeline(contrib1Id),
        ensurePersonalTimeline(contrib2Id),
        ensurePersonalTimeline(viewerId),
        ensurePersonalTimeline(outsiderId),
      ]);

    ownerPersonalTimelineId = ownerPersonal.timeline.id;
    contrib1PersonalTimelineId = c1Personal.timeline.id;
    contrib2PersonalTimelineId = c2Personal.timeline.id;
    viewerPersonalTimelineId = viewerPersonal.timeline.id;
  });

  after(async () => {
    const userIds = [ownerId, contrib1Id, contrib2Id, viewerId, outsiderId].filter(
      Boolean
    );

    if (userIds.length > 0) {
      const userTimelines = await testDb
        .select({ id: timelines.id })
        .from(timelines)
        .where(inArray(timelines.ownerId, userIds));
      const timelineIds = userTimelines.map((t) => t.id);

      await testDb
        .delete(syncMutationReceipts)
        .where(inArray(syncMutationReceipts.userId, userIds));

      if (timelineIds.length > 0) {
        await testDb
          .delete(syncChanges)
          .where(inArray(syncChanges.timelineId, timelineIds));

        await testDb
          .delete(timelineInvitations)
          .where(inArray(timelineInvitations.timelineId, timelineIds));

        const timelineEntries = await testDb
          .select({ id: entries.id })
          .from(entries)
          .where(inArray(entries.timelineId, timelineIds));
        const entryIds = timelineEntries.map((e) => e.id);

        if (entryIds.length > 0) {
          await testDb
            .delete(entryAttachments)
            .where(inArray(entryAttachments.entryId, entryIds));
          await testDb
            .delete(entryTags)
            .where(inArray(entryTags.entryId, entryIds));
          await testDb.delete(entries).where(inArray(entries.id, entryIds));
        }

        await testDb
          .delete(timelineMembers)
          .where(inArray(timelineMembers.timelineId, timelineIds));
        await testDb.delete(timelines).where(inArray(timelines.id, timelineIds));
      }

      await testDb.delete(tags).where(inArray(tags.userId, userIds));
      await testDb.delete(users).where(inArray(users.id, userIds));
    }

    await pool.end();
  });

  test("1. Shared timeline creation, update, and personal timeline protection", async () => {
    const ownerActor = {
      id: ownerId,
      email: ownerEmail,
      displayName: "Phase 9 Owner",
    };

    const created = await createSharedTimeline(ownerId, {
      title: "Autumn Roadtrip",
      description: "Shared memories from the coastal drive",
    });
    sharedTimelineId = created.id;

    assert.equal(created.isPersonal, false);
    assert.equal(created.role, "owner");
    assert.equal(created.title, "Autumn Roadtrip");
    assert.equal(created.description, "Shared memories from the coastal drive");
    assert.equal(created.memberCount, 1);

    // Owner updates shared timeline metadata
    const updated = await updateSharedTimeline(ownerId, sharedTimelineId, {
      title: "Autumn Coastal Roadtrip",
      description: "Updated shared description",
    });
    assert.equal(updated.title, "Autumn Coastal Roadtrip");
    assert.equal(updated.description, "Updated shared description");

    // Personal timeline CANNOT receive invitations or be deleted (403)
    await assert.rejects(
      () =>
        createTimelineInvitation(ownerActor, ownerPersonalTimelineId, {
          email: contrib1Email,
          role: "contributor",
        }),
      (err: unknown) =>
        err instanceof CollaborationError && err.statusCode === 403
    );

    await assert.rejects(
      () => deleteSharedTimeline(ownerId, ownerPersonalTimelineId),
      (err: unknown) =>
        err instanceof CollaborationError && err.statusCode === 403
    );

    // Outsider cannot view owner's personal timeline or shared timeline
    assert.equal(await canViewTimeline(ownerPersonalTimelineId, outsiderId), false);
    assert.equal(await canViewTimeline(sharedTimelineId, outsiderId), false);
  });

  test("2. Invitation security: hashed token storage, duplicate/self/role guards, revoke, expire, decline, and concurrent accept", async () => {
    const ownerActor = {
      id: ownerId,
      email: ownerEmail,
      displayName: "Phase 9 Owner",
    };
    const contrib1Actor = {
      id: contrib1Id,
      email: contrib1Email,
      displayName: "Phase 9 Contributor One",
    };

    // Self-invitation rejected
    await assert.rejects(
      () =>
        createTimelineInvitation(ownerActor, sharedTimelineId, {
          email: ownerEmail.toUpperCase(),
          role: "contributor",
        }),
      (err: unknown) =>
        err instanceof CollaborationError && err.statusCode === 400
    );

    // Owner invites Contributor 1
    const c1Invite = await createTimelineInvitation(
      ownerActor,
      sharedTimelineId,
      { email: contrib1Email, role: "contributor" }
    );

    assert.equal(c1Invite.emailDeliveryConfigured, false);
    assert.equal(c1Invite.status, "pending");
    assert.equal(c1Invite.role, "contributor");
    assert.equal("tokenHash" in c1Invite, false, "tokenHash must never be leaked");

    const c1RawToken = extractRawToken(c1Invite.invitePath);
    const expectedHash = hashInvitationToken(c1RawToken);

    // Verify DB stores ONLY SHA-256 token_hash (never raw token)
    const [dbInv] = await testDb
      .select()
      .from(timelineInvitations)
      .where(eq(timelineInvitations.id, c1Invite.id))
      .limit(1);
    assert.ok(dbInv);
    assert.equal(dbInv.tokenHash, expectedHash);
    assert.notEqual(dbInv.tokenHash, c1RawToken);

    // Duplicate pending invite for same email rejected (409)
    await assert.rejects(
      () =>
        createTimelineInvitation(ownerActor, sharedTimelineId, {
          email: contrib1Email.toUpperCase(),
          role: "viewer",
        }),
      (err: unknown) =>
        err instanceof CollaborationError && err.statusCode === 409
    );

    // Invitee sees pending invitation in inbox
    const c1Inbox = await listPendingInvitationsForInvitee(contrib1Email);
    assert.ok(c1Inbox.some((i) => i.id === c1Invite.id));

    // Preview for wrong email shows emailMatches=false & canAccept=false
    const wrongPreview = await getInvitationPreviewByToken(
      c1RawToken,
      outsiderEmail
    );
    assert.equal(wrongPreview.emailMatches, false);
    assert.equal(wrongPreview.canAccept, false);

    // Wrong email cannot accept (403)
    await assert.rejects(
      () =>
        acceptInvitation({
          tokenOrId: c1RawToken,
          actorId: outsiderId,
          actorEmail: outsiderEmail,
        }),
      (err: unknown) =>
        err instanceof AuthorizationError && err.statusCode === 403
    );

    // Concurrent double-acceptance: exactly 1 succeeds, 1 fails with 410
    const results = await Promise.allSettled([
      acceptInvitation({
        tokenOrId: c1RawToken,
        actorId: contrib1Id,
        actorEmail: contrib1Email,
      }),
      acceptInvitation({
        tokenOrId: c1RawToken,
        actorId: contrib1Id,
        actorEmail: contrib1Email,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    assert.equal(fulfilled.length, 1, "Exactly one concurrent accept must succeed");
    assert.equal(rejected.length, 1, "Second concurrent accept must fail");
    assert.ok(
      rejected[0].reason instanceof CollaborationError &&
        rejected[0].reason.statusCode === 410
    );

    // Token reuse after acceptance fails (410)
    await assert.rejects(
      () =>
        acceptInvitation({
          tokenOrId: c1RawToken,
          actorId: contrib1Id,
          actorEmail: contrib1Email,
        }),
      (err: unknown) =>
        err instanceof CollaborationError && err.statusCode === 410
    );

    // Exactly one active membership row for Contributor 1 with role='contributor'
    const c1Memberships = await testDb
      .select()
      .from(timelineMembers)
      .where(
        and(
          eq(timelineMembers.timelineId, sharedTimelineId),
          eq(timelineMembers.userId, contrib1Id),
          isNull(timelineMembers.deletedAt)
        )
      );
    assert.equal(c1Memberships.length, 1);
    assert.equal(c1Memberships[0].role, "contributor");

    // Re-inviting an already active member fails (409)
    await assert.rejects(
      () =>
        createTimelineInvitation(ownerActor, sharedTimelineId, {
          email: contrib1Email,
          role: "viewer",
        }),
      (err: unknown) =>
        err instanceof CollaborationError && err.statusCode === 409
    );

    // Contributor CANNOT invite others (403)
    await assert.rejects(
      () =>
        createTimelineInvitation(contrib1Actor, sharedTimelineId, {
          email: outsiderEmail,
          role: "viewer",
        }),
      (err: unknown) => err instanceof AuthorizationError && err.statusCode === 403
    );

    // Revocation flow
    const revokeTarget = await createTimelineInvitation(
      ownerActor,
      sharedTimelineId,
      { email: outsiderEmail, role: "viewer" }
    );
    const revokeToken = extractRawToken(revokeTarget.invitePath);
    await revokeTimelineInvitation(ownerId, sharedTimelineId, revokeTarget.id);
    await assert.rejects(
      () =>
        acceptInvitation({
          tokenOrId: revokeToken,
          actorId: outsiderId,
          actorEmail: outsiderEmail,
        }),
      (err: unknown) =>
        err instanceof CollaborationError && err.statusCode === 410
    );

    // Expiration flow (backdate expiresAt in DB)
    const expTarget = await createTimelineInvitation(
      ownerActor,
      sharedTimelineId,
      { email: outsiderEmail, role: "viewer" }
    );
    const expToken = extractRawToken(expTarget.invitePath);
    await testDb
      .update(timelineInvitations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(timelineInvitations.id, expTarget.id));
    await assert.rejects(
      () =>
        acceptInvitation({
          tokenOrId: expToken,
          actorId: outsiderId,
          actorEmail: outsiderEmail,
        }),
      (err: unknown) =>
        err instanceof CollaborationError && err.statusCode === 410
    );

    // Decline flow
    const declineTarget = await createTimelineInvitation(
      ownerActor,
      sharedTimelineId,
      { email: outsiderEmail, role: "viewer" }
    );
    const declineToken = extractRawToken(declineTarget.invitePath);
    const declined = await declineInvitation({
      tokenOrId: declineToken,
      actorEmail: outsiderEmail,
    });
    assert.equal(declined.status, "declined");
    await assert.rejects(
      () =>
        acceptInvitation({
          tokenOrId: declineToken,
          actorId: outsiderId,
          actorEmail: outsiderEmail,
        }),
      (err: unknown) =>
        err instanceof CollaborationError && err.statusCode === 410
    );

    // Add Contributor 2 and Viewer via invitations
    const c2Invite = await createTimelineInvitation(
      ownerActor,
      sharedTimelineId,
      { email: contrib2Email, role: "contributor" }
    );
    await acceptInvitation({
      tokenOrId: extractRawToken(c2Invite.invitePath),
      actorId: contrib2Id,
      actorEmail: contrib2Email,
    });

    const viewerInvite = await createTimelineInvitation(
      ownerActor,
      sharedTimelineId,
      { email: viewerEmail, role: "viewer" }
    );
    await acceptInvitation({
      tokenOrId: extractRawToken(viewerInvite.invitePath),
      actorId: viewerId,
      actorEmail: viewerEmail,
    });

    const members = await listTimelineMembers(ownerId, sharedTimelineId);
    assert.equal(members.length, 4);

    // Owner can inspect timeline invitations; Contributor/Viewer cannot
    const ownerInvList = await listTimelineInvitationsForOwner(
      ownerId,
      sharedTimelineId
    );
    assert.ok(ownerInvList.length >= 6);
    await assert.rejects(
      () => listTimelineInvitationsForOwner(viewerId, sharedTimelineId),
      (err: unknown) => err instanceof AuthorizationError && err.statusCode === 403
    );
  });

  test("3. Full RBAC permission matrix across Owner, Contributor, Viewer, and Outsider", async () => {
    // Timeline-level checks
    assert.equal(await canManageTimeline(sharedTimelineId, ownerId), true);
    assert.equal(await canManageTimeline(sharedTimelineId, contrib1Id), false);
    assert.equal(await canManageTimeline(sharedTimelineId, viewerId), false);
    assert.equal(await canManageTimeline(sharedTimelineId, outsiderId), false);

    assert.equal(await canCreateEntry(sharedTimelineId, ownerId), true);
    assert.equal(await canCreateEntry(sharedTimelineId, contrib1Id), true);
    assert.equal(await canCreateEntry(sharedTimelineId, viewerId), false);
    assert.equal(await canCreateEntry(sharedTimelineId, outsiderId), false);

    assert.equal(await canViewTimeline(sharedTimelineId, viewerId), true);
    assert.equal(await canViewTimeline(sharedTimelineId, outsiderId), false);

    // Create entries via Sync Push for Owner, Contributor 1, and Contributor 2
    ownerEntryId = crypto.randomUUID();
    contrib1EntryId = crypto.randomUUID();
    contrib2EntryId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const ownerPush = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: ownerEntryId,
          operation: "create",
          baseVersion: null,
          clientUpdatedAt: nowIso,
          payload: {
            timelineId: sharedTimelineId,
            title: "Owner opening note",
            bodyMarkdown: "Written by owner",
            entryDate: "2026-12-07",
          },
        },
      ]
    );
    assert.equal(ownerPush.results[0].status, "applied");

    const c1Push = await processSyncPushBatch(
      { id: contrib1Id, personalTimelineId: contrib1PersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: contrib1EntryId,
          operation: "create",
          baseVersion: null,
          clientUpdatedAt: nowIso,
          payload: {
            timelineId: sharedTimelineId,
            title: "Contributor 1 memory",
            bodyMarkdown: "Written by contributor 1",
            entryDate: "2026-12-07",
          },
        },
      ]
    );
    assert.equal(c1Push.results[0].status, "applied");

    const c2Push = await processSyncPushBatch(
      { id: contrib2Id, personalTimelineId: contrib2PersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: contrib2EntryId,
          operation: "create",
          baseVersion: null,
          clientUpdatedAt: nowIso,
          payload: {
            timelineId: sharedTimelineId,
            title: "Contributor 2 memory",
            bodyMarkdown: "Written by contributor 2",
            entryDate: "2026-12-07",
          },
        },
      ]
    );
    assert.equal(c2Push.results[0].status, "applied");

    // Verify entry authorId is strictly server-assigned
    const [c1EntryRow] = await testDb
      .select()
      .from(entries)
      .where(eq(entries.id, contrib1EntryId))
      .limit(1);
    assert.equal(c1EntryRow.authorId, contrib1Id);

    // Entry-level RBAC matrix
    // Owner can edit & delete anyone's entry on their timeline
    assert.equal(await canEditEntry(ownerEntryId, ownerId), true);
    assert.equal(await canEditEntry(contrib1EntryId, ownerId), true);
    assert.equal(await canDeleteEntry(contrib1EntryId, ownerId), true);

    // Contributor 1 can edit/delete OWN entry, CANNOT edit/delete Owner's or Contributor 2's
    assert.equal(await canEditEntry(contrib1EntryId, contrib1Id), true);
    assert.equal(await canDeleteEntry(contrib1EntryId, contrib1Id), true);
    assert.equal(await canEditEntry(ownerEntryId, contrib1Id), false);
    assert.equal(await canDeleteEntry(ownerEntryId, contrib1Id), false);
    assert.equal(await canEditEntry(contrib2EntryId, contrib1Id), false);
    assert.equal(await canDeleteEntry(contrib2EntryId, contrib1Id), false);

    // requireEntryAccessForUser enforces 403 for Contributor editing other author's entry
    await assert.rejects(
      () => requireEntryAccessForUser(ownerEntryId, "edit", contrib1Id),
      (err: unknown) => err instanceof AuthorizationError && err.statusCode === 403
    );
    await assert.rejects(
      () => requireEntryAccessForUser(contrib2EntryId, "delete", contrib1Id),
      (err: unknown) => err instanceof AuthorizationError && err.statusCode === 403
    );

    // Viewer can view, CANNOT edit or delete ANY entry
    assert.equal(await canEditEntry(ownerEntryId, viewerId), false);
    assert.equal(await canDeleteEntry(ownerEntryId, viewerId), false);
    await requireEntryAccessForUser(ownerEntryId, "view", viewerId);
    await assert.rejects(
      () => requireEntryAccessForUser(ownerEntryId, "edit", viewerId),
      (err: unknown) => err instanceof AuthorizationError && err.statusCode === 403
    );

    // Outsider denied even view (404)
    await assert.rejects(
      () => requireEntryAccessForUser(ownerEntryId, "view", outsiderId),
      (err: unknown) => err instanceof AuthorizationError && err.statusCode === 404
    );

    // Member & timeline management restrictions
    await assert.rejects(
      () =>
        changeTimelineMemberRole(
          contrib1Id,
          sharedTimelineId,
          viewerId,
          "contributor"
        ),
      (err: unknown) => err instanceof AuthorizationError && err.statusCode === 403
    );

    await assert.rejects(
      () => removeTimelineMember(contrib1Id, sharedTimelineId, viewerId),
      (err: unknown) => err instanceof AuthorizationError && err.statusCode === 403
    );

    // Owner cannot demote or remove self
    await assert.rejects(
      () =>
        changeTimelineMemberRole(
          ownerId,
          sharedTimelineId,
          ownerId,
          "contributor"
        ),
      (err: unknown) =>
        err instanceof CollaborationError && err.statusCode === 400
    );
    await assert.rejects(
      () => removeTimelineMember(ownerId, sharedTimelineId, ownerId),
      (err: unknown) =>
        err instanceof CollaborationError && err.statusCode === 400
    );
  });

  test("4. Sync push & pull RBAC enforcement + revoked-access isolation", async () => {
    const nowIso = new Date().toISOString();
    const ownerActor = {
      id: ownerId,
      personalTimelineId: ownerPersonalTimelineId,
    };
    const c1Actor = {
      id: contrib1Id,
      personalTimelineId: contrib1PersonalTimelineId,
    };
    const viewerActor = {
      id: viewerId,
      personalTimelineId: viewerPersonalTimelineId,
    };

    // Viewer CANNOT push create/update/delete to shared timeline
    const viewerCreateId = crypto.randomUUID();
    const viewerPush = await processSyncPushBatch(viewerActor, [
      {
        id: crypto.randomUUID(),
        entityType: "entry",
        entityId: viewerCreateId,
        operation: "create",
        baseVersion: null,
        clientUpdatedAt: nowIso,
        payload: {
          timelineId: sharedTimelineId,
          title: "Unauthorized viewer note",
          bodyMarkdown: "Should be rejected",
          entryDate: "2026-12-07",
        },
      },
      {
        id: crypto.randomUUID(),
        entityType: "entry",
        entityId: ownerEntryId,
        operation: "update",
        baseVersion: 1,
        clientUpdatedAt: nowIso,
        payload: {
          timelineId: sharedTimelineId,
          title: "Tampered by viewer",
          bodyMarkdown: "Tampered",
          entryDate: "2026-12-07",
        },
      },
      {
        id: crypto.randomUUID(),
        entityType: "entry",
        entityId: ownerEntryId,
        operation: "delete",
        baseVersion: 1,
        clientUpdatedAt: nowIso,
        payload: {
          timelineId: sharedTimelineId,
        },
      },
    ]);
    for (const result of viewerPush.results) {
      assert.equal(result.status, "rejected");
      assert.equal(result.error?.retryable, false);
    }

    // Contributor 1 CANNOT push edit or delete to Owner's or Contributor 2's entry
    const c1UnauthorizedPush = await processSyncPushBatch(c1Actor, [
      {
        id: crypto.randomUUID(),
        entityType: "entry",
        entityId: ownerEntryId,
        operation: "update",
        baseVersion: 1,
        clientUpdatedAt: nowIso,
        payload: {
          timelineId: sharedTimelineId,
          title: "Hijacked owner note",
          bodyMarkdown: "Nope",
          entryDate: "2026-12-07",
        },
      },
      {
        id: crypto.randomUUID(),
        entityType: "entry",
        entityId: contrib2EntryId,
        operation: "delete",
        baseVersion: 1,
        clientUpdatedAt: nowIso,
        payload: {
          timelineId: sharedTimelineId,
        },
      },
    ]);
    for (const result of c1UnauthorizedPush.results) {
      assert.equal(result.status, "rejected");
      assert.equal(result.error?.retryable, false);
    }

    // Owner CAN edit Contributor 1's entry via sync push (authorId remains contrib1Id!)
    const ownerEditC1 = await processSyncPushBatch(ownerActor, [
      {
        id: crypto.randomUUID(),
        entityType: "entry",
        entityId: contrib1EntryId,
        operation: "update",
        baseVersion: 1,
        clientUpdatedAt: nowIso,
        payload: {
          timelineId: sharedTimelineId,
          title: "Contributor 1 memory (edited by owner)",
          bodyMarkdown: "Owner refined this note",
          entryDate: "2026-12-07",
        },
      },
    ]);
    assert.equal(ownerEditC1.results[0].status, "applied");
    const [afterOwnerEdit] = await testDb
      .select()
      .from(entries)
      .where(eq(entries.id, contrib1EntryId))
      .limit(1);
    assert.equal(afterOwnerEdit.title, "Contributor 1 memory (edited by owner)");
    assert.equal(
      afterOwnerEdit.authorId,
      contrib1Id,
      "Owner edit must preserve original authorId"
    );

    // Viewer & Contributor pull receives shared entries + live timelines + currentUserId
    const viewerPull = await processSyncPull(viewerActor, {
      cursor: 0,
      limit: 100,
    });
    assert.equal(viewerPull.currentUserId, viewerId);
    const viewerSharedMeta = viewerPull.timelines.find(
      (t) => t.id === sharedTimelineId
    );
    assert.ok(viewerSharedMeta);
    assert.equal(viewerSharedMeta.role, "viewer");
    const pulledC1Entry = viewerPull.entries.find((e) => e.id === contrib1EntryId);
    assert.ok(pulledC1Entry);
    assert.equal(pulledC1Entry.authorName, "Phase 9 Contributor One");

    // Owner changes Viewer -> Contributor and then removes Contributor 1
    const promoted = await changeTimelineMemberRole(
      ownerId,
      sharedTimelineId,
      viewerId,
      "contributor"
    );
    assert.equal(promoted.role, "contributor");
    assert.equal(await canCreateEntry(sharedTimelineId, viewerId), true);

    // Baseline cursor for Contributor 1 before removal
    const c1PullBeforeRemoval = await processSyncPull(c1Actor, {
      cursor: 0,
      limit: 100,
    });
    assert.ok(
      c1PullBeforeRemoval.timelines.some((t) => t.id === sharedTimelineId)
    );
    const cursorBeforeRemoval = c1PullBeforeRemoval.nextCursor;

    // Owner removes Contributor 1
    await removeTimelineMember(ownerId, sharedTimelineId, contrib1Id);

    // Owner creates a new post-revocation entry on the shared timeline
    const postRevokeEntryId = crypto.randomUUID();
    const postRevokePush = await processSyncPushBatch(ownerActor, [
      {
        id: crypto.randomUUID(),
        entityType: "entry",
        entityId: postRevokeEntryId,
        operation: "create",
        baseVersion: null,
        clientUpdatedAt: nowIso,
        payload: {
          timelineId: sharedTimelineId,
          title: "Secret post-revocation note",
          bodyMarkdown: "Removed contributor must never pull this",
          entryDate: "2026-12-07",
        },
      },
    ]);
    assert.equal(postRevokePush.results[0].status, "applied");

    // Removed Contributor 1 CANNOT push to the shared timeline anymore
    const c1RevokedPush = await processSyncPushBatch(c1Actor, [
      {
        id: crypto.randomUUID(),
        entityType: "entry",
        entityId: contrib1EntryId,
        operation: "update",
        baseVersion: 2,
        clientUpdatedAt: nowIso,
        payload: {
          timelineId: sharedTimelineId,
          title: "Revoked user edit attempt",
          bodyMarkdown: "Should fail",
          entryDate: "2026-12-07",
        },
      },
    ]);
    assert.equal(c1RevokedPush.results[0].status, "rejected");
    assert.equal(c1RevokedPush.results[0].error?.retryable, false);

    // Removed Contributor 1 CANNOT pull post-revocation entries and timeline disappears from live timelines
    const c1PullAfterRemoval = await processSyncPull(c1Actor, {
      cursor: cursorBeforeRemoval,
      limit: 100,
    });
    assert.equal(
      c1PullAfterRemoval.timelines.some((t) => t.id === sharedTimelineId),
      false,
      "Revoked shared timeline must not be listed in active pull.timelines"
    );
    assert.equal(
      c1PullAfterRemoval.entries.some((e) => e.id === postRevokeEntryId),
      false,
      "Removed member must never pull post-revocation shared entries"
    );

    // Removed Contributor 1 still has full access to their own personal timeline
    const c1PersonalPush = await processSyncPushBatch(c1Actor, [
      {
        id: crypto.randomUUID(),
        entityType: "entry",
        entityId: crypto.randomUUID(),
        operation: "create",
        baseVersion: null,
        clientUpdatedAt: nowIso,
        payload: {
          timelineId: contrib1PersonalTimelineId,
          title: "My own private note",
          bodyMarkdown: "Still works normally",
          entryDate: "2026-12-07",
        },
      },
    ]);
    assert.equal(c1PersonalPush.results[0].status, "applied");

    // Owner soft-deletes shared timeline cleanly
    await deleteSharedTimeline(ownerId, sharedTimelineId);
    const ownerTimelinesAfterDelete = await listUserTimelinesWithCounts(ownerId);
    assert.equal(
      ownerTimelinesAfterDelete.some((t) => t.id === sharedTimelineId),
      false
    );
  });
});
