import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { eq, inArray } from "drizzle-orm";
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
  timelineMembers,
  timelines,
  users,
} from "@/lib/db/schema/index";
import {
  ensurePersonalTimeline,
  upsertMemoraUser,
} from "@/lib/services/personal-timeline";
import { processSyncPushBatch } from "@/lib/sync/server/push-service";
import { processSyncPull } from "@/lib/sync/server/pull-service";
import {
  computeBackoffDelayMs,
  hasExceededMaxAttempts,
  isRetryableHttpStatus,
  parseRetryAfterMs,
} from "@/lib/sync/retry-policy";
import {
  syncPullQuerySchema,
  syncPushRequestSchema,
} from "@/lib/validation/sync";
import {
  markdownToTiptapJson,
  tiptapJsonToMarkdown,
} from "@/lib/utils/markdown";

const connectionString =
  process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL must be configured to run sync tests.");
}

const pool = new Pool({ connectionString });
const testDb = drizzle(pool, { schema });

const runId = crypto.randomUUID().slice(0, 8);
const ownerEmail = `phase6-owner-${runId}@test.memora.invalid`;
const viewerEmail = `phase6-viewer-${runId}@test.memora.invalid`;
const outsiderEmail = `phase6-outsider-${runId}@test.memora.invalid`;

let ownerId = "";
let ownerPersonalTimelineId = "";
let viewerId = "";
let viewerPersonalTimelineId = "";
let outsiderId = "";
let outsiderPersonalTimelineId = "";
let sharedTimelineId = "";

describe("Phase 6 — Retry Policy, Validation & Markdown Round-Trip", () => {
  test("classifies HTTP statuses and computes exponential backoff with Retry-After", () => {
    assert.equal(isRetryableHttpStatus(400), false);
    assert.equal(isRetryableHttpStatus(401), false);
    assert.equal(isRetryableHttpStatus(403), false);
    assert.equal(isRetryableHttpStatus(404), false);
    assert.equal(isRetryableHttpStatus(422), false);
    assert.equal(isRetryableHttpStatus(408), true);
    assert.equal(isRetryableHttpStatus(429), true);
    assert.equal(isRetryableHttpStatus(500), true);
    assert.equal(isRetryableHttpStatus(503), true);

    assert.equal(parseRetryAfterMs("30"), 30_000);
    assert.equal(parseRetryAfterMs("invalid-value"), null);

    const nowMs = Date.UTC(2026, 11, 6, 12, 0, 0);
    const futureDate = new Date(nowMs + 45_000).toUTCString();
    assert.equal(parseRetryAfterMs(futureDate, nowMs), 45_000);

    const d1 = computeBackoffDelayMs(1, { randomValue: 0.5 });
    const d2 = computeBackoffDelayMs(2, { randomValue: 0.5 });
    const d3 = computeBackoffDelayMs(3, { randomValue: 0.5 });
    assert.equal(d1, 2_000);
    assert.equal(d2, 4_000);
    assert.equal(d3, 8_000);

    const withRetryAfter = computeBackoffDelayMs(1, {
      retryAfterMs: 25_000,
      randomValue: 0.5,
    });
    assert.equal(withRetryAfter, 25_000);

    assert.equal(hasExceededMaxAttempts(7), false);
    assert.equal(hasExceededMaxAttempts(8), true);
  });

  test("validates sync push batches and pull query bounds via Zod", () => {
    assert.equal(syncPushRequestSchema.safeParse({ mutations: [] }).success, false);

    const validPush = syncPushRequestSchema.safeParse({
      mutations: [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: crypto.randomUUID(),
          operation: "create",
          baseVersion: null,
          payload: {
            title: "Morning Tea",
            bodyMarkdown: "Warm light on the desk.",
            entryDate: "2026-12-06",
            tags: ["morning"],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
    });
    assert.equal(validPush.success, true);

    const validPull = syncPullQuerySchema.safeParse({
      cursor: "42",
      limit: "25",
    });
    assert.equal(validPull.success, true);
    if (validPull.success) {
      assert.equal(validPull.data.cursor, 42);
      assert.equal(validPull.data.limit, 25);
    }

    assert.equal(
      syncPullQuerySchema.safeParse({ cursor: "-1", limit: "25" }).success,
      false
    );
    assert.equal(
      syncPullQuerySchema.safeParse({ cursor: "0", limit: "250" }).success,
      false
    );
  });

  test("round-trips Markdown to Tiptap JSON and back cleanly", () => {
    const md = [
      "## Afternoon Walk",
      "",
      "Stopped by the **old bakery** and bought *sourdough*.",
      "",
      "- Pine trail",
      "- River bridge",
      "",
      "> Quiet air after the rain.",
    ].join("\n");

    const doc = markdownToTiptapJson(md);
    const back = tiptapJsonToMarkdown(doc);
    assert.ok(back.includes("## Afternoon Walk"));
    assert.ok(back.includes("**old bakery**"));
    assert.ok(back.includes("*sourdough*"));
    assert.ok(back.includes("- Pine trail"));
    assert.ok(back.includes("> Quiet air after the rain."));
  });
});

describe("Phase 6 — Live Neon Sync Push, Pull, Idempotency & Conflict Resolution", () => {
  before(async () => {
    const [owner, viewer, outsider] = await Promise.all([
      upsertMemoraUser({ email: ownerEmail, displayName: "Sync Owner" }, testDb),
      upsertMemoraUser({ email: viewerEmail, displayName: "Sync Viewer" }, testDb),
      upsertMemoraUser(
        { email: outsiderEmail, displayName: "Sync Outsider" },
        testDb
      ),
    ]);

    ownerId = owner.id;
    viewerId = viewer.id;
    outsiderId = outsider.id;

    const [ownerPersonal, viewerPersonal, outsiderPersonal] = await Promise.all([
      ensurePersonalTimeline(ownerId, testDb),
      ensurePersonalTimeline(viewerId, testDb),
      ensurePersonalTimeline(outsiderId, testDb),
    ]);

    ownerPersonalTimelineId = ownerPersonal.timeline.id;
    viewerPersonalTimelineId = viewerPersonal.timeline.id;
    outsiderPersonalTimelineId = outsiderPersonal.timeline.id;

    const [shared] = await testDb
      .insert(timelines)
      .values({
        ownerId,
        title: `Shared Sync Test ${runId}`,
        isPersonal: false,
      })
      .returning();
    sharedTimelineId = shared.id;

    await testDb.insert(timelineMembers).values([
      { timelineId: sharedTimelineId, userId: ownerId, role: "owner" },
      { timelineId: sharedTimelineId, userId: viewerId, role: "viewer" },
    ]);
  });

  after(async () => {
    const userIds = [ownerId, viewerId, outsiderId].filter(Boolean);
    const ownedTimelines =
      userIds.length > 0
        ? await testDb
            .select({ id: timelines.id })
            .from(timelines)
            .where(inArray(timelines.ownerId, userIds))
        : [];
    const timelineIds = Array.from(
      new Set(
        [
          ownerPersonalTimelineId,
          viewerPersonalTimelineId,
          outsiderPersonalTimelineId,
          sharedTimelineId,
          ...ownedTimelines.map((t) => t.id),
        ].filter(Boolean)
      )
    );

    if (userIds.length > 0) {
      await testDb
        .delete(syncMutationReceipts)
        .where(inArray(syncMutationReceipts.userId, userIds));
    }
    if (timelineIds.length > 0) {
      await testDb
        .delete(syncChanges)
        .where(inArray(syncChanges.timelineId, timelineIds));

      const tlEntries = await testDb
        .select({ id: entries.id })
        .from(entries)
        .where(inArray(entries.timelineId, timelineIds));
      const entryIds = tlEntries.map((e) => e.id);
      if (entryIds.length > 0) {
        await testDb
          .delete(entryTags)
          .where(inArray(entryTags.entryId, entryIds));
        await testDb
          .delete(entryAttachments)
          .where(inArray(entryAttachments.entryId, entryIds));
        await testDb.delete(entries).where(inArray(entries.id, entryIds));
      }

      await testDb
        .delete(timelineMembers)
        .where(inArray(timelineMembers.timelineId, timelineIds));
      await testDb
        .delete(timelines)
        .where(inArray(timelines.id, timelineIds));
    }
    if (userIds.length > 0) {
      await testDb.delete(tags).where(inArray(tags.userId, userIds));
      await testDb.delete(users).where(inArray(users.id, userIds));
    }
    await pool.end();
  });

  test("pushes entry create/update/attachment metadata and replays idempotently", async () => {
    const entryId = crypto.randomUUID();
    const attachmentId = crypto.randomUUID();
    const createMutationId = crypto.randomUUID();
    const updateMutationId = crypto.randomUUID();
    const attMutationId = crypto.randomUUID();

    // 1. Push create + attachment metadata
    const push1 = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: createMutationId,
          entityType: "entry",
          entityId: entryId,
          operation: "create",
          baseVersion: null,
          payload: {
            timelineId: null,
            title: "First Cloud Entry",
            bodyMarkdown: "Written offline and pushed once online.",
            entryDate: "2026-12-06",
            tags: ["offline", "sync"],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
        {
          id: attMutationId,
          entityType: "attachment",
          entityId: attachmentId,
          operation: "create",
          baseVersion: null,
          payload: {
            entryId,
            cloudinaryPublicId: null,
            cloudinarySecureUrl: null,
            mimeType: "image/webp",
            width: 1200,
            height: 900,
            fileSizeBytes: 84200,
            sortOrder: 0,
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );

    assert.equal(push1.results.length, 2);
    assert.equal(push1.results[0].status, "applied");
    assert.equal(push1.results[0].serverVersion, 1);
    assert.equal(push1.results[1].status, "applied");

    // 2. Re-send exact same createMutationId -> already_applied, version remains 1
    const replay = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: createMutationId,
          entityType: "entry",
          entityId: entryId,
          operation: "create",
          baseVersion: null,
          payload: {
            timelineId: null,
            title: "First Cloud Entry",
            bodyMarkdown: "Written offline and pushed once online.",
            entryDate: "2026-12-06",
            tags: ["offline", "sync"],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );

    assert.equal(replay.results[0].status, "already_applied");
    assert.equal(replay.results[0].serverVersion, 1);

    // 3. Push valid update with baseVersion 1 -> version 2
    const push2 = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: updateMutationId,
          entityType: "entry",
          entityId: entryId,
          operation: "update",
          baseVersion: 1,
          payload: {
            timelineId: null,
            title: "First Cloud Entry (Revised)",
            bodyMarkdown: "Updated after first sync.",
            entryDate: "2026-12-06",
            tags: ["offline", "sync", "revised"],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );

    assert.equal(push2.results[0].status, "applied");
    assert.equal(push2.results[0].serverVersion, 2);

    const [stored] = await testDb
      .select()
      .from(entries)
      .where(eq(entries.id, entryId));
    assert.equal(stored.version, 2);
    assert.equal(stored.title, "First Cloud Entry (Revised)");

    const [storedAtt] = await testDb
      .select()
      .from(entryAttachments)
      .where(eq(entryAttachments.id, attachmentId));
    assert.equal(storedAtt.entryId, entryId);
    assert.equal(storedAtt.mimeType, "image/webp");
  });

  test("detects edit-vs-edit, delete-vs-edit, and edit-vs-delete conflicts and isolates partial batches", async () => {
    const entryId = crypto.randomUUID();
    const otherEntryId = crypto.randomUUID();

    // Create base entry at v1
    await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: entryId,
          operation: "create",
          baseVersion: null,
          payload: {
            timelineId: null,
            title: "Shared Conflict Seed",
            bodyMarkdown: "Initial paragraph.",
            entryDate: "2026-12-06",
            tags: [],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );

    // Device B updates v1 -> v2
    const devBUpdate = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: entryId,
          operation: "update",
          baseVersion: 1,
          payload: {
            timelineId: null,
            title: "Device B Title",
            bodyMarkdown: "Device B paragraph.",
            entryDate: "2026-12-06",
            tags: ["device-b"],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );
    assert.equal(devBUpdate.results[0].serverVersion, 2);

    // Partial batch: stale Device A edit (conflict) + brand-new entry (applied)
    const mixedBatch = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: entryId,
          operation: "update",
          baseVersion: 1, // Stale! Server is v2
          payload: {
            timelineId: null,
            title: "Device A Stale Title",
            bodyMarkdown: "Device A stale paragraph.",
            entryDate: "2026-12-06",
            tags: ["device-a"],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: otherEntryId,
          operation: "create",
          baseVersion: null,
          payload: {
            timelineId: null,
            title: "Independent Entry in Same Batch",
            bodyMarkdown: "Must succeed even when sibling conflicts.",
            entryDate: "2026-12-06",
            tags: [],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );

    assert.equal(mixedBatch.results[0].status, "conflict");
    assert.equal(mixedBatch.results[0].serverVersion, 2);
    assert.equal(mixedBatch.results[0].conflictEntry?.title, "Device B Title");
    assert.equal(mixedBatch.results[1].status, "applied");
    assert.equal(mixedBatch.results[1].serverVersion, 1);

    // Local-delete vs cloud-edit conflict (stale delete with baseVersion 1 against v2)
    const staleDelete = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: entryId,
          operation: "delete",
          baseVersion: 1,
          payload: { deletedAt: new Date().toISOString() },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );
    assert.equal(staleDelete.results[0].status, "conflict");
    assert.equal(staleDelete.results[0].conflictEntry?.deletedAt, null);

    // Cloud deletes entry properly with baseVersion 2 -> v3 tombstone
    const validDelete = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: entryId,
          operation: "delete",
          baseVersion: 2,
          payload: { deletedAt: new Date().toISOString() },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );
    assert.equal(validDelete.results[0].status, "applied");
    assert.equal(validDelete.results[0].serverVersion, 3);

    // Stale local edit against deleted v3 entry (baseVersion 2) -> conflict with deletedAt != null
    const staleEditVsDelete = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: entryId,
          operation: "update",
          baseVersion: 2,
          payload: {
            timelineId: null,
            title: "Edited Offline While Deleted",
            bodyMarkdown: "Must trigger local_edit_cloud_delete conflict.",
            entryDate: "2026-12-06",
            tags: [],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );
    assert.equal(staleEditVsDelete.results[0].status, "conflict");
    assert.ok(staleEditVsDelete.results[0].conflictEntry?.deletedAt);

    // Explicit resolution ("Keep local") rebases onto v3 and restores entry -> v4
    const resolvedRestore = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: entryId,
          operation: "update",
          baseVersion: 3,
          payload: {
            timelineId: null,
            title: "Restored After Conflict Resolution",
            bodyMarkdown: "Kept local copy deliberately.",
            entryDate: "2026-12-06",
            tags: [],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );
    assert.equal(resolvedRestore.results[0].status, "applied");
    assert.equal(resolvedRestore.results[0].serverVersion, 4);

    const [restoredRow] = await testDb
      .select()
      .from(entries)
      .where(eq(entries.id, entryId));
    assert.equal(restoredRow.deletedAt, null);
    assert.equal(restoredRow.version, 4);
  });

  test("enforces timeline authorization on push and pull, and supports paginated incremental pull", async () => {
    // Viewer cannot push to shared timeline
    const viewerPush = await processSyncPushBatch(
      { id: viewerId, personalTimelineId: viewerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: crypto.randomUUID(),
          operation: "create",
          baseVersion: null,
          payload: {
            timelineId: sharedTimelineId,
            title: "Unauthorized Viewer Entry",
            bodyMarkdown: "Must be rejected.",
            entryDate: "2026-12-06",
            tags: [],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );
    assert.equal(viewerPush.results[0].status, "rejected");
    assert.equal(viewerPush.results[0].error?.retryable, false);

    // Outsider cannot push to owner's personal timeline
    const outsiderPush = await processSyncPushBatch(
      { id: outsiderId, personalTimelineId: outsiderPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: crypto.randomUUID(),
          operation: "create",
          baseVersion: null,
          payload: {
            timelineId: ownerPersonalTimelineId,
            title: "Unauthorized Outsider Entry",
            bodyMarkdown: "Must be rejected.",
            entryDate: "2026-12-06",
            tags: [],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );
    assert.equal(outsiderPush.results[0].status, "rejected");

    // Outsider pull returns zero of owner's personal entries
    const outsiderPull = await processSyncPull(
      { id: outsiderId, personalTimelineId: outsiderPersonalTimelineId },
      { cursor: 0, limit: 50 },
      testDb
    );
    assert.equal(outsiderPull.entries.length, 0);

    // Paginated pull for owner with limit = 2 walks all changes cleanly
    let cursor = 0;
    const seenEntryIds = new Set<string>();
    let pages = 0;
    while (pages < 10) {
      const page = await processSyncPull(
        { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
        { cursor, limit: 2 },
        testDb
      );
      for (const e of page.entries) {
        seenEntryIds.add(e.id);
      }
      assert.ok(page.nextCursor >= cursor);
      cursor = page.nextCursor;
      pages += 1;
      if (!page.hasMore) break;
    }

    assert.ok(seenEntryIds.size >= 3);
    assert.ok(cursor > 0);

    // Incremental pull at latest cursor returns empty
    const incrementalEmpty = await processSyncPull(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      { cursor, limit: 50 },
      testDb
    );
    assert.equal(incrementalEmpty.entries.length, 0);
    assert.equal(incrementalEmpty.hasMore, false);

    // Push a brand-new entry and then delete it -> incremental pull delivers tombstone
    const tombstoneEntryId = crypto.randomUUID();
    await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: tombstoneEntryId,
          operation: "create",
          baseVersion: null,
          payload: {
            timelineId: null,
            title: "Will Be Deleted",
            bodyMarkdown: "Testing tombstone propagation.",
            entryDate: "2026-12-06",
            tags: [],
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );

    await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "entry",
          entityId: tombstoneEntryId,
          operation: "delete",
          baseVersion: 1,
          payload: { deletedAt: new Date().toISOString() },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );

    const incrementalTombstone = await processSyncPull(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      { cursor, limit: 50 },
      testDb
    );
    const pulledDeleted = incrementalTombstone.entries.find(
      (e) => e.id === tombstoneEntryId
    );
    assert.ok(pulledDeleted, "Deleted entry tombstone should arrive on pull");
    assert.ok(
      pulledDeleted.deletedAt !== null,
      "Pulled entry must carry non-null deletedAt tombstone"
    );
  });
});
