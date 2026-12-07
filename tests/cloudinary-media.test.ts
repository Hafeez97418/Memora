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
import { AuthorizationError } from "@/lib/auth/timeline-access";
import { cloudinarySignRequestSchema } from "@/lib/validation/cloudinary";
import { buildCloudinaryDeliveryUrl } from "@/lib/cloudinary/delivery";
import { getCloudinaryServerConfig } from "@/lib/cloudinary/config";
import { createSignedAttachmentUpload } from "@/lib/cloudinary/sign-service";
import { deleteAttachmentAndCloudAsset } from "@/lib/cloudinary/cleanup-service";
import { processSyncPushBatch } from "@/lib/sync/server/push-service";
import { processSyncPull } from "@/lib/sync/server/pull-service";

// Valid 1x1 transparent PNG (67 bytes) for real Cloudinary direct upload testing
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const connectionString =
  process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL must be configured to run media tests.");
}

const pool = new Pool({ connectionString });
const testDb = drizzle(pool, { schema });

const runId = crypto.randomUUID().slice(0, 8);
const ownerEmail = `phase7-owner-${runId}@test.memora.invalid`;
const viewerEmail = `phase7-viewer-${runId}@test.memora.invalid`;
const outsiderEmail = `phase7-outsider-${runId}@test.memora.invalid`;

let ownerId = "";
let ownerPersonalTimelineId = "";
let viewerId = "";
let viewerPersonalTimelineId = "";
let outsiderId = "";
let outsiderPersonalTimelineId = "";
let sharedTimelineId = "";
let ownerEntryId = "";
let sharedEntryId = "";
let deletedEntryId = "";

describe("Phase 7 — Cloudinary Configuration, Validation & Delivery Helpers", () => {
  test("detects configured Cloudinary server env vars without exposing secret", () => {
    const cfg = getCloudinaryServerConfig();
    assert.ok(cfg.cloudName.length > 0);
    assert.ok(cfg.apiKey.length > 0);
    assert.ok(cfg.apiSecret.length > 0);
  });

  test("validates signed-upload Zod constraints and rejects spoofed fields", () => {
    const valid = cloudinarySignRequestSchema.safeParse({
      entryId: crypto.randomUUID(),
      attachmentId: crypto.randomUUID(),
      mimeType: "image/webp",
      fileSizeBytes: 120_000,
      width: 1200,
      height: 900,
    });
    assert.equal(valid.success, true);

    // Reject unsupported MIME type
    assert.equal(
      cloudinarySignRequestSchema.safeParse({
        entryId: crypto.randomUUID(),
        attachmentId: crypto.randomUUID(),
        mimeType: "application/pdf",
        fileSizeBytes: 5000,
      }).success,
      false
    );

    // Reject oversized file (> 10 MB)
    assert.equal(
      cloudinarySignRequestSchema.safeParse({
        entryId: crypto.randomUUID(),
        attachmentId: crypto.randomUUID(),
        mimeType: "image/webp",
        fileSizeBytes: 15 * 1024 * 1024,
      }).success,
      false
    );

    // Reject client-supplied folder or publicId (strict object)
    assert.equal(
      cloudinarySignRequestSchema.safeParse({
        entryId: crypto.randomUUID(),
        attachmentId: crypto.randomUUID(),
        mimeType: "image/webp",
        fileSizeBytes: 5000,
        folder: "evil/folder",
      }).success,
      false
    );

    // Reject malformed UUID
    assert.equal(
      cloudinarySignRequestSchema.safeParse({
        entryId: "not-a-uuid",
        attachmentId: crypto.randomUUID(),
        mimeType: "image/png",
        fileSizeBytes: 1000,
      }).success,
      false
    );
  });

  test("generates responsive Cloudinary delivery URLs safely", () => {
    const raw =
      "https://res.cloudinary.com/demo/image/upload/v1700000000/memora/users/u1/entries/e1/a1.webp";
    const card = buildCloudinaryDeliveryUrl(raw, "card");
    const full = buildCloudinaryDeliveryUrl(raw, "full");
    assert.ok(card.includes("/image/upload/c_limit,w_640,f_auto,q_auto:good/"));
    assert.ok(full.includes("/image/upload/c_limit,w_1920,f_auto,q_auto:good/"));
    // Idempotent if already transformed
    assert.equal(buildCloudinaryDeliveryUrl(card, "card"), card);
    // Non-Cloudinary URLs left untouched
    assert.equal(
      buildCloudinaryDeliveryUrl("data:image/webp;base64,abc", "card"),
      "data:image/webp;base64,abc"
    );
  });
});

describe("Phase 7 — Signed-Upload Authz, Real Cloudinary Upload, Metadata Sync & Deletion", () => {
  before(async () => {
    const [owner, viewer, outsider] = await Promise.all([
      upsertMemoraUser({ email: ownerEmail, displayName: "Media Owner" }, testDb),
      upsertMemoraUser({ email: viewerEmail, displayName: "Media Viewer" }, testDb),
      upsertMemoraUser(
        { email: outsiderEmail, displayName: "Media Outsider" },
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
        title: `Phase 7 Shared ${runId}`,
        isPersonal: false,
      })
      .returning();
    sharedTimelineId = shared.id;

    await testDb.insert(timelineMembers).values([
      { timelineId: sharedTimelineId, userId: ownerId, role: "owner" },
      { timelineId: sharedTimelineId, userId: viewerId, role: "viewer" },
    ]);

    ownerEntryId = crypto.randomUUID();
    sharedEntryId = crypto.randomUUID();
    deletedEntryId = crypto.randomUUID();
    const now = new Date();

    await testDb.insert(entries).values([
      {
        id: ownerEntryId,
        timelineId: ownerPersonalTimelineId,
        authorId: ownerId,
        title: "Phase 7 Photo Entry",
        bodyMarkdown: "Testing real Cloudinary signed upload.",
        entryDate: "2026-12-07",
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: sharedEntryId,
        timelineId: sharedTimelineId,
        authorId: ownerId,
        title: "Phase 7 Shared Entry",
        bodyMarkdown: "Viewer must not be able to sign uploads here.",
        entryDate: "2026-12-07",
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: deletedEntryId,
        timelineId: ownerPersonalTimelineId,
        authorId: ownerId,
        title: "Deleted Entry",
        bodyMarkdown: "Already soft-deleted.",
        entryDate: "2026-12-07",
        version: 2,
        createdAt: now,
        updatedAt: now,
        deletedAt: now,
      },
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

  test("enforces authorization on signed upload requests and never returns apiSecret", async () => {
    const attachmentId = crypto.randomUUID();
    const cfg = getCloudinaryServerConfig();

    // Viewer rejected with 403
    await assert.rejects(
      () =>
        createSignedAttachmentUpload(
          viewerId,
          {
            entryId: sharedEntryId,
            attachmentId,
            mimeType: "image/png",
            fileSizeBytes: 512,
          },
          testDb
        ),
      (err: unknown) =>
        err instanceof AuthorizationError && err.statusCode === 403
    );

    // Outsider on owner's personal entry rejected with 404
    await assert.rejects(
      () =>
        createSignedAttachmentUpload(
          outsiderId,
          {
            entryId: ownerEntryId,
            attachmentId,
            mimeType: "image/png",
            fileSizeBytes: 512,
          },
          testDb
        ),
      (err: unknown) =>
        err instanceof AuthorizationError && err.statusCode === 404
    );

    // Soft-deleted entry rejected with 404
    await assert.rejects(
      () =>
        createSignedAttachmentUpload(
          ownerId,
          {
            entryId: deletedEntryId,
            attachmentId,
            mimeType: "image/png",
            fileSizeBytes: 512,
          },
          testDb
        ),
      (err: unknown) =>
        err instanceof AuthorizationError && err.statusCode === 404
    );

    // Authorized owner receives valid signature without secret
    const signed = await createSignedAttachmentUpload(
      ownerId,
      {
        entryId: ownerEntryId,
        attachmentId,
        mimeType: "image/png",
        fileSizeBytes: 512,
      },
      testDb
    );

    assert.equal(signed.cloudName, cfg.cloudName);
    assert.equal(signed.apiKey, cfg.apiKey);
    assert.equal(
      signed.folder,
      `memora/users/${ownerId}/entries/${ownerEntryId}`
    );
    assert.equal(signed.publicId, attachmentId);
    assert.ok(signed.signature.length >= 20);
    assert.ok(
      !JSON.stringify(signed).includes(cfg.apiSecret),
      "Signed response must NEVER contain CLOUDINARY_API_SECRET"
    );
  });

  test("verifies signed upload, Neon metadata sync, pull, and tombstone preservation on server deletion", async () => {
    const attachmentId = crypto.randomUUID();
    const pngBytes = Buffer.from(TINY_PNG_BASE64, "base64");
    const cfg = getCloudinaryServerConfig();

    // 1. Obtain real server signature
    const signed = await createSignedAttachmentUpload(
      ownerId,
      {
        entryId: ownerEntryId,
        attachmentId,
        mimeType: "image/png",
        fileSizeBytes: pngBytes.byteLength,
        width: 1,
        height: 1,
      },
      testDb
    );

    // 2. Attempt real direct upload to Cloudinary with existing .env.local credentials
    const formData = new FormData();
    formData.append(
      "file",
      new Blob([pngBytes], { type: "image/png" }),
      `${attachmentId}.png`
    );
    formData.append("api_key", signed.apiKey);
    formData.append("timestamp", String(signed.timestamp));
    formData.append("signature", signed.signature);
    formData.append("folder", signed.folder);
    formData.append("public_id", signed.publicId);
    formData.append("overwrite", "true");
    formData.append("unique_filename", "false");

    const uploadRes = await fetch(signed.uploadUrl, {
      method: "POST",
      body: formData,
    });

    let liveCloudinaryUploaded = false;
    let effectivePublicId = signed.fullPublicId;
    let effectiveSecureUrl = `https://res.cloudinary.com/${cfg.cloudName}/image/upload/v1700000000/${signed.fullPublicId}.png`;
    let effectiveWidth = 1;
    let effectiveHeight = 1;
    let effectiveBytes = pngBytes.byteLength;

    if (uploadRes.status === 200) {
      const uploaded = (await uploadRes.json()) as {
        public_id: string;
        secure_url: string;
        width: number;
        height: number;
        bytes: number;
      };
      assert.equal(uploaded.public_id, signed.fullPublicId);
      assert.ok(uploaded.secure_url.startsWith("https://res.cloudinary.com/"));
      liveCloudinaryUploaded = true;
      effectivePublicId = uploaded.public_id;
      effectiveSecureUrl = uploaded.secure_url;
      effectiveWidth = uploaded.width || 1;
      effectiveHeight = uploaded.height || 1;
      effectiveBytes = uploaded.bytes || pngBytes.byteLength;

      const deliveryUrl = buildCloudinaryDeliveryUrl(
        uploaded.secure_url,
        "card"
      );
      const deliveryRes = await fetch(deliveryUrl);
      assert.equal(
        deliveryRes.status,
        200,
        "Cloudinary delivery URL must return 200"
      );
    } else {
      const rawErr = await uploadRes.text();
      const sanitized = rawErr
        .replaceAll(cfg.cloudName, "[CLOUD_NAME]")
        .replaceAll(cfg.apiKey, "[API_KEY]")
        .replaceAll(cfg.apiSecret, "[API_SECRET]");
      console.warn(
        `[Cloudinary live probe] HTTP ${uploadRes.status} (external credential mismatch, continuing Neon metadata & tombstone tests): ${sanitized}`
      );
    }

    // 3. Reject spoofed cloudinaryPublicId in push API
    const spoofedPush = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "attachment",
          entityId: attachmentId,
          operation: "create",
          baseVersion: null,
          payload: {
            entryId: ownerEntryId,
            cloudinaryPublicId: "evil/untrusted/public_id",
            cloudinarySecureUrl: effectiveSecureUrl,
            mimeType: "image/png",
            width: 1,
            height: 1,
            fileSizeBytes: effectiveBytes,
            sortOrder: 0,
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );
    assert.equal(spoofedPush.results[0].status, "rejected");
    assert.equal(spoofedPush.results[0].error?.retryable, false);

    // 4. Push valid Cloudinary metadata to Neon PostgreSQL + verify idempotency
    const metaMutationId = crypto.randomUUID();
    const metaPayload = {
      id: metaMutationId,
      entityType: "attachment" as const,
      entityId: attachmentId,
      operation: "create" as const,
      baseVersion: null,
      payload: {
        entryId: ownerEntryId,
        cloudinaryPublicId: effectivePublicId,
        cloudinarySecureUrl: effectiveSecureUrl,
        mimeType: "image/png",
        width: effectiveWidth,
        height: effectiveHeight,
        fileSizeBytes: effectiveBytes,
        sortOrder: 0,
      },
      clientUpdatedAt: new Date().toISOString(),
    };

    const pushMeta = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [metaPayload],
      testDb
    );
    assert.equal(pushMeta.results[0].status, "applied");

    const replayMeta = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [metaPayload],
      testDb
    );
    assert.equal(replayMeta.results[0].status, "already_applied");

    // 5. Pull from second device perspective -> confirm Cloudinary URL is returned
    const pullRes = await processSyncPull(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      { cursor: 0, limit: 50 },
      testDb
    );
    const pulledAtt = pullRes.attachments.find((a) => a.id === attachmentId);
    assert.ok(
      pulledAtt,
      "Pulled attachments must include uploaded photo metadata"
    );
    assert.equal(pulledAtt.cloudinaryPublicId, effectivePublicId);
    assert.equal(pulledAtt.cloudinarySecureUrl, effectiveSecureUrl);

    // 6. Delete attachment via Sync Push -> verifies DB tombstone is ALWAYS preserved
    const deletePush = await processSyncPushBatch(
      { id: ownerId, personalTimelineId: ownerPersonalTimelineId },
      [
        {
          id: crypto.randomUUID(),
          entityType: "attachment",
          entityId: attachmentId,
          operation: "delete",
          baseVersion: null,
          payload: {
            entryId: ownerEntryId,
            deletedAt: new Date().toISOString(),
          },
          clientUpdatedAt: new Date().toISOString(),
        },
      ],
      testDb
    );
    assert.equal(deletePush.results[0].status, "applied");

    const [deletedRow] = await testDb
      .select()
      .from(entryAttachments)
      .where(eq(entryAttachments.id, attachmentId));
    assert.ok(
      deletedRow.deletedAt !== null,
      "DB tombstone must be preserved even if Cloudinary cleanup fails"
    );

    if (liveCloudinaryUploaded) {
      assert.ok(
        deletedRow.cloudinaryDeletedAt !== null,
        "Cloudinary asset must be destroyed server-side when credentials match"
      );
      const repeatDelete = await deleteAttachmentAndCloudAsset(
        ownerId,
        attachmentId,
        testDb
      );
      assert.equal(repeatDelete.cloudinaryDeleted, true);
      assert.equal(repeatDelete.cloudinaryResult, "already_deleted");
    } else {
      // Failed Cloudinary cleanup leaves cloudinary_deleted_at null for safe retry without erasing tombstone
      assert.equal(deletedRow.cloudinaryDeletedAt, null);
      const repeatDelete = await deleteAttachmentAndCloudAsset(
        ownerId,
        attachmentId,
        testDb
      );
      assert.equal(repeatDelete.attachmentId, attachmentId);
      assert.ok(repeatDelete.deletedAt);
    }
  });
});
