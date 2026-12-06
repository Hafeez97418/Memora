import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "@/lib/db/schema/index";
import {
  entries,
  entryAttachments,
  entryTags,
  tags,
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
  requireEntryAccessForUser as requireEntryAccess,
  requireTimelineMemberForUser as requireTimelineMember,
  requireTimelineRoleForUser as requireTimelineRole,
} from "@/lib/auth/timeline-access";

const connectionString =
  process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL must be configured to run database tests.");
}

const pool = new Pool({ connectionString });
const testDb = drizzle(pool, { schema });

const runId = crypto.randomUUID().slice(0, 8);
const ownerEmail = `phase5-owner-${runId}@test.memora.invalid`;
const contributorEmail = `phase5-contrib-${runId}@test.memora.invalid`;
const viewerEmail = `phase5-viewer-${runId}@test.memora.invalid`;
const outsiderEmail = `phase5-outsider-${runId}@test.memora.invalid`;

let ownerId = "";
let contributorId = "";
let viewerId = "";
let outsiderId = "";
const createdTimelineIds: string[] = [];
const createdEntryIds: string[] = [];

describe("Phase 5 — Neon PostgreSQL Schema, Personal Timeline & Authorization", () => {
  before(async () => {
    const [owner, contributor, viewer, outsider] = await Promise.all([
      upsertMemoraUser({ email: ownerEmail, displayName: "Owner Test" }, testDb),
      upsertMemoraUser(
        { email: contributorEmail, displayName: "Contributor Test" },
        testDb
      ),
      upsertMemoraUser({ email: viewerEmail, displayName: "Viewer Test" }, testDb),
      upsertMemoraUser(
        { email: outsiderEmail, displayName: "Outsider Test" },
        testDb
      ),
    ]);

    ownerId = owner.id;
    contributorId = contributor.id;
    viewerId = viewer.id;
    outsiderId = outsider.id;
  });

  after(async () => {
    const testUserIds = [ownerId, contributorId, viewerId, outsiderId].filter(
      Boolean
    );

    if (testUserIds.length > 0) {
      const ownedTimelines = await testDb
        .select({ id: timelines.id })
        .from(timelines)
        .where(inArray(timelines.ownerId, testUserIds));

      const allTimelineIds = Array.from(
        new Set([...createdTimelineIds, ...ownedTimelines.map((t) => t.id)])
      );

      if (allTimelineIds.length > 0) {
        const timelineEntries = await testDb
          .select({ id: entries.id })
          .from(entries)
          .where(inArray(entries.timelineId, allTimelineIds));

        const allEntryIds = Array.from(
          new Set([...createdEntryIds, ...timelineEntries.map((e) => e.id)])
        );

        if (allEntryIds.length > 0) {
          await testDb
            .delete(entryTags)
            .where(inArray(entryTags.entryId, allEntryIds));
          await testDb
            .delete(entryAttachments)
            .where(inArray(entryAttachments.entryId, allEntryIds));
          await testDb.delete(entries).where(inArray(entries.id, allEntryIds));
        }

        await testDb
          .delete(timelineMembers)
          .where(inArray(timelineMembers.timelineId, allTimelineIds));
        await testDb
          .delete(timelines)
          .where(inArray(timelines.id, allTimelineIds));
      }

      await testDb.delete(tags).where(inArray(tags.userId, testUserIds));
      await testDb.delete(users).where(inArray(users.id, testUserIds));
    }

    await pool.end();
  });

  test("all seven Memora tables exist in PostgreSQL public schema", async () => {
    const result = await testDb.execute<{ table_name: string }>(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'users',
          'timelines',
          'timeline_members',
          'entries',
          'entry_attachments',
          'tags',
          'entry_tags'
        )
      ORDER BY table_name
    `);

    const names = result.rows.map((r) => r.table_name);
    assert.deepEqual(names, [
      "entries",
      "entry_attachments",
      "entry_tags",
      "tags",
      "timeline_members",
      "timelines",
      "users",
    ]);
  });

  test("personal timeline initialization is idempotent and safe under concurrent calls", async () => {
    const results = await Promise.all([
      ensurePersonalTimeline(ownerId, testDb),
      ensurePersonalTimeline(ownerId, testDb),
      ensurePersonalTimeline(ownerId, testDb),
      ensurePersonalTimeline(ownerId, testDb),
    ]);

    const uniqueTimelineIds = new Set(results.map((r) => r.timeline.id));
    assert.equal(uniqueTimelineIds.size, 1);

    const personalId = results[0].timeline.id;
    createdTimelineIds.push(personalId);

    assert.equal(results[0].timeline.isPersonal, true);
    assert.equal(results[0].timeline.ownerId, ownerId);
    assert.equal(results[0].membership.role, "owner");

    const repeat = await ensurePersonalTimeline(ownerId, testDb);
    assert.equal(repeat.timeline.id, personalId);

    const dbTimelines = await testDb
      .select()
      .from(timelines)
      .where(
        and(
          eq(timelines.ownerId, ownerId),
          eq(timelines.isPersonal, true),
          isNull(timelines.deletedAt)
        )
      );
    assert.equal(dbTimelines.length, 1);

    const dbMembers = await testDb
      .select()
      .from(timelineMembers)
      .where(
        and(
          eq(timelineMembers.timelineId, personalId),
          eq(timelineMembers.userId, ownerId),
          isNull(timelineMembers.deletedAt)
        )
      );
    assert.equal(dbMembers.length, 1);
  });

  test("foreign keys, unique constraints, and check constraints reject invalid data", async () => {
    const fakeUuid = crypto.randomUUID();

    await assert.rejects(
      testDb.insert(entries).values({
        timelineId: fakeUuid,
        authorId: ownerId,
        title: "Orphan entry",
        bodyMarkdown: "",
        entryDate: "2026-12-06",
      })
    );

    const [tag] = await testDb
      .insert(tags)
      .values({ userId: ownerId, name: "Winter" })
      .returning();
    assert.equal(tag.name, "Winter");

    await assert.rejects(
      testDb.insert(tags).values({ userId: ownerId, name: "winter" })
    );

    const [otherUserTag] = await testDb
      .insert(tags)
      .values({ userId: contributorId, name: "winter" })
      .returning();
    assert.equal(otherUserTag.userId, contributorId);

    const { timeline: personal } = await ensurePersonalTimeline(ownerId, testDb);
    await assert.rejects(
      testDb.insert(entries).values({
        timelineId: personal.id,
        authorId: ownerId,
        title: "Bad lat",
        bodyMarkdown: "",
        entryDate: "2026-12-06",
        latitude: "91.000000",
        longitude: "0.000000",
      })
    );
  });

  test("personal timeline privacy & unknown timeline UUID do not leak data", async () => {
    const { timeline: personal } = await ensurePersonalTimeline(ownerId, testDb);

    assert.equal(await canViewTimeline(personal.id, ownerId, testDb), true);
    assert.equal(await canCreateEntry(personal.id, ownerId, testDb), true);
    assert.equal(await canManageTimeline(personal.id, ownerId, testDb), true);

    assert.equal(await canViewTimeline(personal.id, outsiderId, testDb), false);
    assert.equal(await canCreateEntry(personal.id, outsiderId, testDb), false);
    assert.equal(
      await canManageTimeline(personal.id, outsiderId, testDb),
      false
    );

    await assert.rejects(
      requireTimelineMember(personal.id, outsiderId, testDb),
      (err: unknown) =>
        err instanceof AuthorizationError && err.statusCode === 404
    );

    await assert.rejects(
      requireTimelineMember(crypto.randomUUID(), ownerId, testDb),
      (err: unknown) =>
        err instanceof AuthorizationError && err.statusCode === 404
    );
  });

  test("role permissions enforce owner, contributor, viewer, and revoked member rules", async () => {
    const [shared] = await testDb
      .insert(timelines)
      .values({
        ownerId,
        title: "Shared Cascade Notes",
        isPersonal: false,
      })
      .returning();
    createdTimelineIds.push(shared.id);

    await testDb.insert(timelineMembers).values([
      { timelineId: shared.id, userId: ownerId, role: "owner" },
      { timelineId: shared.id, userId: contributorId, role: "contributor" },
      { timelineId: shared.id, userId: viewerId, role: "viewer" },
    ]);

    await assert.rejects(
      testDb.insert(timelineMembers).values({
        timelineId: shared.id,
        userId: contributorId,
        role: "viewer",
      })
    );

    const [ownerEntry] = await testDb
      .insert(entries)
      .values({
        timelineId: shared.id,
        authorId: ownerId,
        title: "Owner Note",
        bodyMarkdown: "Owner text",
        entryDate: "2026-12-06",
      })
      .returning();
    createdEntryIds.push(ownerEntry.id);

    const [contribEntry] = await testDb
      .insert(entries)
      .values({
        timelineId: shared.id,
        authorId: contributorId,
        title: "Contributor Note",
        bodyMarkdown: "Contributor text",
        entryDate: "2026-12-06",
      })
      .returning();
    createdEntryIds.push(contribEntry.id);

    const [att] = await testDb
      .insert(entryAttachments)
      .values({
        entryId: ownerEntry.id,
        mimeType: "image/webp",
        width: 1200,
        height: 900,
        fileSizeBytes: 51200,
        sortOrder: 0,
      })
      .returning();
    assert.equal(att.cloudinaryPublicId, null);

    const [ownerTag] = await testDb
      .select()
      .from(tags)
      .where(and(eq(tags.userId, ownerId), eq(tags.name, "Winter")))
      .limit(1);

    await testDb
      .insert(entryTags)
      .values({ entryId: ownerEntry.id, tagId: ownerTag.id });

    await assert.rejects(
      testDb
        .insert(entryTags)
        .values({ entryId: ownerEntry.id, tagId: ownerTag.id })
    );

    // Owner permissions
    assert.equal(await canManageTimeline(shared.id, ownerId, testDb), true);
    assert.equal(await canEditEntry(ownerEntry.id, ownerId, testDb), true);
    assert.equal(await canEditEntry(contribEntry.id, ownerId, testDb), true);

    // Contributor permissions
    assert.equal(await canViewTimeline(shared.id, contributorId, testDb), true);
    assert.equal(await canCreateEntry(shared.id, contributorId, testDb), true);
    assert.equal(
      await canEditEntry(contribEntry.id, contributorId, testDb),
      true
    );
    assert.equal(
      await canEditEntry(ownerEntry.id, contributorId, testDb),
      false
    );
    assert.equal(
      await canDeleteEntry(ownerEntry.id, contributorId, testDb),
      false
    );
    assert.equal(
      await canManageTimeline(shared.id, contributorId, testDb),
      false
    );

    await assert.rejects(
      requireEntryAccess(ownerEntry.id, "edit", contributorId, testDb),
      (err: unknown) =>
        err instanceof AuthorizationError && err.statusCode === 403
    );
    await assert.rejects(
      requireTimelineRole(shared.id, ["owner"], contributorId, testDb),
      (err: unknown) =>
        err instanceof AuthorizationError && err.statusCode === 403
    );

    // Viewer permissions
    assert.equal(await canViewTimeline(shared.id, viewerId, testDb), true);
    assert.equal(await canCreateEntry(shared.id, viewerId, testDb), false);
    assert.equal(await canEditEntry(ownerEntry.id, viewerId, testDb), false);
    assert.equal(await canEditEntry(contribEntry.id, viewerId, testDb), false);
    assert.equal(await canManageTimeline(shared.id, viewerId, testDb), false);

    await assert.rejects(
      requireTimelineRole(shared.id, ["owner", "contributor"], viewerId, testDb),
      (err: unknown) =>
        err instanceof AuthorizationError && err.statusCode === 403
    );

    // Revoke contributor membership via soft-delete (`deleted_at`)
    await testDb
      .update(timelineMembers)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(timelineMembers.timelineId, shared.id),
          eq(timelineMembers.userId, contributorId)
        )
      );

    assert.equal(
      await canViewTimeline(shared.id, contributorId, testDb),
      false
    );
    assert.equal(
      await canCreateEntry(shared.id, contributorId, testDb),
      false
    );
    assert.equal(
      await canEditEntry(contribEntry.id, contributorId, testDb),
      false
    );
    await assert.rejects(
      requireTimelineMember(shared.id, contributorId, testDb),
      (err: unknown) =>
        err instanceof AuthorizationError && err.statusCode === 404
    );

    // Revoking membership must NOT cascade-delete authored journal entries
    const [preservedEntry] = await testDb
      .select()
      .from(entries)
      .where(eq(entries.id, contribEntry.id))
      .limit(1);
    assert.equal(preservedEntry?.id, contribEntry.id);
    assert.equal(preservedEntry?.deletedAt, null);
  });
});
