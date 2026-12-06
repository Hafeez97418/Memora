import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  attachmentMetadataSchema,
  createEntrySchema,
  createTagSchema,
  createTimelineSchema,
  entryTagAssociationSchema,
  paginationQuerySchema,
  timelineMembershipInputSchema,
  timelineRoleSchema,
  updateEntrySchema,
  updateTimelineSchema,
  uuidSchema,
  validateWithSchema,
  ValidationError,
} from "@/lib/validation/index";

const VALID_UUID_1 = "550e8400-e29b-41d4-a716-446655440000";
const VALID_UUID_2 = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

describe("Zod API Validation Schemas (T22)", () => {
  test("validates well-formed UUIDs and rejects malformed UUIDs", () => {
    assert.equal(validateWithSchema(uuidSchema, VALID_UUID_1), VALID_UUID_1);
    assert.throws(
      () => validateWithSchema(uuidSchema, "not-a-uuid"),
      ValidationError
    );
    assert.throws(() => validateWithSchema(uuidSchema, ""), ValidationError);
  });

  test("validates allowed timeline roles and rejects invalid role values", () => {
    assert.equal(validateWithSchema(timelineRoleSchema, "owner"), "owner");
    assert.equal(
      validateWithSchema(timelineRoleSchema, "contributor"),
      "contributor"
    );
    assert.equal(validateWithSchema(timelineRoleSchema, "viewer"), "viewer");
    assert.throws(
      () => validateWithSchema(timelineRoleSchema, "admin"),
      ValidationError
    );
    assert.throws(
      () => validateWithSchema(timelineRoleSchema, ""),
      ValidationError
    );
  });

  test("validates timeline creation and blocks client spoofing of owner/isPersonal", () => {
    const valid = validateWithSchema(createTimelineSchema, {
      title: "  Autumn Travels  ",
    });
    assert.equal(valid.title, "Autumn Travels");

    assert.throws(
      () => validateWithSchema(createTimelineSchema, {}),
      ValidationError
    );
    assert.throws(
      () => validateWithSchema(createTimelineSchema, { title: "   " }),
      ValidationError
    );

    assert.throws(
      () =>
        validateWithSchema(createTimelineSchema, {
          title: "Hack",
          isPersonal: true,
        }),
      ValidationError
    );

    assert.throws(
      () =>
        validateWithSchema(updateTimelineSchema, {
          title: "Renamed",
          isPersonal: false,
        }),
      ValidationError
    );
  });

  test("validates entry creation, coordinate ranges, and paired lat/lng", () => {
    const valid = validateWithSchema(createEntrySchema, {
      id: VALID_UUID_1,
      title: "Morning Walk",
      bodyMarkdown: "Quiet pine trail.",
      entryDate: "2026-12-06",
      locationName: "Cascade Ridge",
      latitude: 47.6062,
      longitude: -122.3321,
      tagIds: [VALID_UUID_2],
    });
    assert.equal(valid.id, VALID_UUID_1);
    assert.equal(valid.latitude, 47.6062);

    assert.throws(
      () =>
        validateWithSchema(createEntrySchema, {
          entryDate: "2026-12-06",
          latitude: 95,
          longitude: 10,
        }),
      ValidationError
    );

    assert.throws(
      () =>
        validateWithSchema(createEntrySchema, {
          entryDate: "2026-12-06",
          latitude: 10,
          longitude: -181,
        }),
      ValidationError
    );

    assert.throws(
      () =>
        validateWithSchema(createEntrySchema, {
          entryDate: "2026-12-06",
          latitude: 45,
        }),
      ValidationError
    );

    assert.throws(
      () =>
        validateWithSchema(createEntrySchema, {
          entryDate: "2026-02-30",
        }),
      ValidationError
    );

    assert.throws(
      () =>
        validateWithSchema(createEntrySchema, {
          title: "No Date",
        }),
      ValidationError
    );

    assert.throws(
      () =>
        validateWithSchema(createEntrySchema, {
          entryDate: "2026-12-06",
          authorId: VALID_UUID_1,
        }),
      ValidationError
    );
  });

  test("validates partial entry updates and rejects empty payloads", () => {
    assert.throws(
      () => validateWithSchema(updateEntrySchema, {}),
      ValidationError
    );

    const valid = validateWithSchema(updateEntrySchema, {
      title: "Updated title",
      expectedVersion: 2,
    });
    assert.equal(valid.title, "Updated title");
    assert.equal(valid.expectedVersion, 2);
  });

  test("validates attachment metadata and rejects invalid dimensions or non-https URLs", () => {
    const valid = validateWithSchema(attachmentMetadataSchema, {
      entryId: VALID_UUID_1,
      cloudinaryPublicId: null,
      cloudinarySecureUrl: null,
      mimeType: "image/webp",
      width: 1200,
      height: 900,
      fileSizeBytes: 64_000,
      sortOrder: 0,
    });
    assert.equal(valid.mimeType, "image/webp");

    assert.throws(
      () =>
        validateWithSchema(attachmentMetadataSchema, {
          entryId: VALID_UUID_1,
          mimeType: "image/webp",
          width: 800,
          height: 600,
          fileSizeBytes: 12_000,
          sortOrder: 5,
        }),
      ValidationError
    );

    assert.throws(
      () =>
        validateWithSchema(attachmentMetadataSchema, {
          entryId: VALID_UUID_1,
          cloudinarySecureUrl: "http://example.com/photo.webp",
          mimeType: "image/webp",
          width: 800,
          height: 600,
          fileSizeBytes: 12_000,
          sortOrder: 0,
        }),
      ValidationError
    );
  });

  test("normalizes tags case-insensitively and validates associations + pagination", () => {
    const tag = validateWithSchema(createTagSchema, {
      name: "  #Winter  Notes ",
    });
    assert.equal(tag.name, "winter notes");

    assert.throws(
      () => validateWithSchema(createTagSchema, { name: "   ###  " }),
      ValidationError
    );

    const assoc = validateWithSchema(entryTagAssociationSchema, {
      entryId: VALID_UUID_1,
      tagId: VALID_UUID_2,
    });
    assert.equal(assoc.entryId, VALID_UUID_1);

    const member = validateWithSchema(timelineMembershipInputSchema, {
      timelineId: VALID_UUID_1,
      userId: VALID_UUID_2,
      role: "contributor",
    });
    assert.equal(member.role, "contributor");

    const pagination = validateWithSchema(paginationQuerySchema, {
      limit: "25",
      offset: "10",
    });
    assert.deepEqual(pagination, { limit: 25, offset: 10 });
  });
});
