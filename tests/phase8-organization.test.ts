import { describe, test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import type {
  JournalEntry,
  LocalEntryAttachment,
  LocalJournalEntry,
} from "@/lib/types/journal";
import {
  extractAvailableMonths,
  groupEntriesByDateSection,
  sortEntriesChronologically,
} from "@/lib/journal/feed-service";
import {
  buildCalendarMonthGrid,
  diffCalendarDays,
  getDaysInCalendarMonth,
  indexEntriesByCalendarDate,
  parseLocalIsoDate,
  shiftCalendarMonth,
} from "@/lib/journal/calendar-service";
import { JournalSearchIndex } from "@/lib/search/search-index";
import {
  buildMatchingExcerpt,
  searchAndFilterEntries,
  splitHighlightSegments,
} from "@/lib/search/search-service";
import {
  countActiveFilters,
  filterJournalEntries,
} from "@/lib/tags/filter-entries";
import { EMPTY_JOURNAL_FILTERS } from "@/lib/tags/tag-types";
import { buildZipArchiveFromData } from "@/lib/export/zip-export";
import type { ExportManifest } from "@/lib/export/export-types";

function makeEntry(overrides: Partial<JournalEntry>): JournalEntry {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    title: overrides.title ?? "Sample Entry",
    excerpt: overrides.excerpt ?? "Quiet journal excerpt.",
    content: overrides.content ?? ["Quiet journal excerpt."],
    entryDate: overrides.entryDate ?? "2026-12-07",
    lastEditedAt: overrides.lastEditedAt ?? "2026-12-07T10:00:00.000Z",
    tags: overrides.tags,
    locationName: overrides.locationName,
    attachmentCount: overrides.attachmentCount ?? 0,
    syncStatus: overrides.syncStatus ?? "synced",
    visibility: overrides.visibility ?? "private",
    timelineName: overrides.timelineName,
  };
}

function makeRawEntry(
  overrides: Partial<LocalJournalEntry>
): LocalJournalEntry {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    title: overrides.title ?? "Sample Entry",
    body_markdown: overrides.body_markdown ?? "Quiet journal body.",
    body_json: overrides.body_json ?? {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Quiet journal body." }],
        },
      ],
    },
    entry_date: overrides.entry_date ?? "2026-12-07",
    created_at: overrides.created_at ?? "2026-12-07T08:00:00.000Z",
    updated_at: overrides.updated_at ?? "2026-12-07T09:00:00.000Z",
    location_name: overrides.location_name ?? null,
    latitude: null,
    longitude: null,
    version: overrides.version ?? 1,
    server_version: overrides.server_version ?? 1,
    deleted_at: overrides.deleted_at ?? null,
    sync_state: overrides.sync_state ?? "synced",
    tags: overrides.tags ?? [],
    visibility: overrides.visibility ?? "private",
    timeline_id: null,
    timeline_name: null,
  };
}

describe("Phase 8 — T35 Chronological Feed & Grouping", () => {
  test("sorts by entryDate descending with lastEditedAt tiebreaker and groups into editorial sections", () => {
    const entries: JournalEntry[] = [
      makeEntry({
        id: "e-old",
        title: "Autumn Walk",
        entryDate: "2026-10-14",
      }),
      makeEntry({
        id: "e-today-1",
        title: "Morning Coffee",
        entryDate: "2026-12-07",
        lastEditedAt: "2026-12-07T08:00:00.000Z",
      }),
      makeEntry({
        id: "e-today-2",
        title: "Evening Notes",
        entryDate: "2026-12-07",
        lastEditedAt: "2026-12-07T20:00:00.000Z",
      }),
      makeEntry({
        id: "e-yesterday",
        title: "Sunday Read",
        entryDate: "2026-12-06",
      }),
      makeEntry({
        id: "e-week",
        title: "Midweek Reflection",
        entryDate: "2026-12-03",
      }),
      makeEntry({
        id: "e-prev-weeks",
        title: "Late November",
        entryDate: "2026-11-20",
      }),
    ];

    const sorted = sortEntriesChronologically(entries);
    assert.deepEqual(
      sorted.map((e) => e.id),
      ["e-today-2", "e-today-1", "e-yesterday", "e-week", "e-prev-weeks", "e-old"]
    );

    const sections = groupEntriesByDateSection(entries, "2026-12-07");
    assert.deepEqual(
      sections.map((s) => s.label),
      ["Today", "Yesterday", "Earlier this week", "Previous weeks", "October 2026"]
    );
    assert.equal(sections[0].entries.length, 2);

    const months = extractAvailableMonths(entries);
    assert.deepEqual(
      months.map((m) => m.value),
      ["2026-12", "2026-11", "2026-10"]
    );
  });
});

describe("Phase 8 — T36 Monthly Calendar Date Correctness", () => {
  test("handles 28/29/30/31-day months, leap years, year transitions, and timezone-safe dates", () => {
    assert.equal(getDaysInCalendarMonth(2024, 1), 29); // Leap year Feb 2024
    assert.equal(getDaysInCalendarMonth(2026, 1), 28); // Non-leap Feb 2026
    assert.equal(getDaysInCalendarMonth(2028, 1), 29); // Leap year Feb 2028
    assert.equal(getDaysInCalendarMonth(2026, 3), 30); // April
    assert.equal(getDaysInCalendarMonth(2026, 11), 31); // December

    const leapFeb = buildCalendarMonthGrid(2024, 1, "2024-02-29");
    assert.equal(leapFeb.daysInMonth, 29);
    assert.equal(leapFeb.days.length % 7, 0);
    const feb29 = leapFeb.days.find((d) => d.isoDate === "2024-02-29");
    assert.ok(feb29 && feb29.inCurrentMonth && feb29.isToday);

    const nextYear = shiftCalendarMonth(2026, 11, 1);
    assert.deepEqual(nextYear, { year: 2027, monthIndex: 0 });
    const prevYear = shiftCalendarMonth(2026, 0, -1);
    assert.deepEqual(prevYear, { year: 2025, monthIndex: 11 });

    // Local ISO date parsing avoids UTC midnight shifting
    const parsed = parseLocalIsoDate("2026-12-07");
    assert.ok(parsed);
    assert.equal(parsed.getFullYear(), 2026);
    assert.equal(parsed.getMonth(), 11);
    assert.equal(parsed.getDate(), 7);
    assert.equal(diffCalendarDays("2026-12-07", "2026-12-06"), 1);

    const byDate = indexEntriesByCalendarDate([
      makeEntry({ id: "a", entryDate: "2026-12-07" }),
      makeEntry({ id: "b", entryDate: "2026-12-07" }),
      makeEntry({ id: "c", entryDate: "2026-12-06" }),
    ]);
    assert.equal(byDate.get("2026-12-07")?.length, 2);
    assert.equal(byDate.get("2026-12-06")?.length, 1);
  });
});

describe("Phase 8 — T37 MiniSearch Offline Full-Text Search & T38 Filters", () => {
  test("indexes title, body, Tiptap JSON, tags, and location; ranks, updates, deletes, and combines with filters", () => {
    const raw1 = makeRawEntry({
      id: "id-1",
      title: "Kyoto Bamboo Trail",
      body_markdown: "Morning rain across Arashiyama grove.",
      body_json: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Morning rain across Arashiyama grove." }],
          },
        ],
      },
      entry_date: "2026-12-07",
      location_name: "Kyoto, Japan",
      tags: ["travel", "morning"],
    });

    const raw2 = makeRawEntry({
      id: "id-2",
      title: "Sourdough Notes",
      body_markdown: "Mentioned Kyoto bakery flour hydration ratios.",
      body_json: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "Mentioned Kyoto bakery flour hydration ratios.",
              },
            ],
          },
        ],
      },
      entry_date: "2026-11-18",
      location_name: "Home Kitchen",
      tags: ["baking"],
    });

    const previews: JournalEntry[] = [
      makeEntry({
        id: "id-1",
        title: raw1.title,
        excerpt: raw1.body_markdown,
        entryDate: raw1.entry_date,
        tags: raw1.tags,
        locationName: raw1.location_name ?? undefined,
        attachmentCount: 2,
      }),
      makeEntry({
        id: "id-2",
        title: raw2.title,
        excerpt: raw2.body_markdown,
        entryDate: raw2.entry_date,
        tags: raw2.tags,
        locationName: raw2.location_name ?? undefined,
        attachmentCount: 0,
      }),
    ];

    const index = new JournalSearchIndex();
    index.syncEntries([raw1, raw2]);

    // Title + location boost ranks Kyoto Bamboo Trail above body-only mention
    const kyotoHits = searchAndFilterEntries({
      index,
      entries: previews,
      query: "kyoto",
      filters: EMPTY_JOURNAL_FILTERS,
    });
    assert.equal(kyotoHits.length, 2);
    assert.equal(kyotoHits[0].entry.id, "id-1");

    // Partial-word (prefix) + tag + location search
    assert.equal(
      searchAndFilterEntries({
        index,
        entries: previews,
        query: "arashi",
        filters: EMPTY_JOURNAL_FILTERS,
      })[0]?.entry.id,
      "id-1"
    );
    assert.equal(
      searchAndFilterEntries({
        index,
        entries: previews,
        query: "kitchen",
        filters: EMPTY_JOURNAL_FILTERS,
      })[0]?.entry.id,
      "id-2"
    );
    assert.equal(
      searchAndFilterEntries({
        index,
        entries: previews,
        query: "baking",
        filters: EMPTY_JOURNAL_FILTERS,
      })[0]?.entry.id,
      "id-2"
    );

    // Search respects combined filters (e.g., query "kyoto" + hasAttachments=true)
    const filteredKyoto = searchAndFilterEntries({
      index,
      entries: previews,
      query: "kyoto",
      filters: { ...EMPTY_JOURNAL_FILTERS, hasAttachments: true },
    });
    assert.equal(filteredKyoto.length, 1);
    assert.equal(filteredKyoto[0].entry.id, "id-1");

    // Incremental update + deletion removal
    const editedRaw2 = {
      ...raw2,
      title: "Matcha Cake Notes",
      body_markdown: "No longer mentions that city.",
      body_json: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "No longer mentions that city." }],
          },
        ],
      },
      version: 2,
      updated_at: "2026-12-07T12:00:00.000Z",
    };
    const syncStats = index.syncEntries([editedRaw2]); // id-1 removed, id-2 updated
    assert.equal(syncStats.updated, 1);
    assert.equal(syncStats.removed, 1);
    assert.equal(index.search("kyoto").length, 0);
    assert.equal(index.search("matcha").length, 1);

    // Highlight segments & contextual excerpt
    const segments = splitHighlightSegments("Kyoto Bamboo Trail", ["kyoto"]);
    assert.equal(segments[0].highlighted, true);
    assert.equal(segments[0].text, "Kyoto");
    const snippet = buildMatchingExcerpt(
      "A ".repeat(60) + "Arashiyama grove in mist.",
      "",
      ["arashiyama"],
      100
    );
    assert.ok(snippet.includes("Arashiyama"));

    // Multi-criteria filter checks
    const combined = filterJournalEntries(previews, {
      ...EMPTY_JOURNAL_FILTERS,
      tags: ["travel"],
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
      hasAttachments: true,
    });
    assert.equal(combined.length, 1);
    assert.equal(combined[0].id, "id-1");
    assert.equal(
      countActiveFilters({
        ...EMPTY_JOURNAL_FILTERS,
        tags: ["travel", "morning"],
        hasAttachments: true,
      }),
      3
    );
  });
});

describe("Phase 8 — T39 Client-Side JSZip Export", () => {
  test("exports Markdown, local binary attachments, manifest.json, filters, and reports missing remote attachments", async () => {
    const entry1 = makeRawEntry({
      id: "11111111-1111-4111-8111-111111111111",
      title: "Forest Walk",
      body_markdown: "## Morning Trail\n\nPine needles after rain.",
      entry_date: "2026-12-07",
      location_name: "Cascade Ridge",
      tags: ["nature", "morning"],
    });

    const entry2 = makeRawEntry({
      id: "22222222-2222-4222-8222-222222222222",
      title: "Forest Walk", // Intentional duplicate title & date to test unique filename collision handling
      body_markdown: "Evening return along the creek.",
      entry_date: "2026-12-07",
      tags: ["evening"],
    });

    const entry3 = makeRawEntry({
      id: "33333333-3333-4333-8333-333333333333",
      title: "November Note",
      body_markdown: "Older note outside December range.",
      entry_date: "2026-11-10",
      tags: ["archive"],
    });

    const fakeWebpBytes = new Uint8Array([82, 73, 70, 70, 12, 0, 0, 0, 87, 69, 66, 80]);
    const localAttachment: LocalEntryAttachment = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      entry_id: entry1.id,
      local_blob: new Blob([fakeWebpBytes], { type: "image/webp" }),
      local_thumb_data_url: "data:image/webp;base64,AAA",
      mime_type: "image/webp",
      width: 1200,
      height: 800,
      file_size_bytes: fakeWebpBytes.byteLength,
      sort_order: 0,
      created_at: "2026-12-07T08:00:00.000Z",
      deleted_at: null,
      alt_text: "Pine trail view",
    };

    const unavailableRemoteAttachment: LocalEntryAttachment = {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      entry_id: entry1.id,
      local_blob: new Blob([], { type: "image/jpeg" }),
      local_thumb_data_url: "",
      mime_type: "image/jpeg",
      width: 800,
      height: 600,
      file_size_bytes: 45000,
      sort_order: 1,
      created_at: "2026-12-07T08:05:00.000Z",
      deleted_at: null,
      cloudinary_url: "https://res.cloudinary.com/demo/image/upload/missing.jpg",
    };

    // 1. Export all entries with simulated failed remote fetch for the non-local attachment
    const result = await buildZipArchiveFromData({
      entries: [entry1, entry2, entry3],
      attachments: [localAttachment, unavailableRemoteAttachment],
      options: { scope: "all", includeAttachments: true },
      fetchImpl: (async () => new Response(null, { status: 404 })) as typeof fetch,
    });

    assert.ok(result.filename.startsWith("memora-export-"));
    assert.ok(result.filename.endsWith(".zip"));

    const loadedZip = await JSZip.loadAsync(await result.blob.arrayBuffer());
    const filePaths = Object.keys(loadedZip.files);

    assert.ok(filePaths.includes("memora-export/manifest.json"));
    const manifestRaw = await loadedZip
      .file("memora-export/manifest.json")!
      .async("string");
    const manifest = JSON.parse(manifestRaw) as ExportManifest;

    assert.equal(manifest.app, "Memora");
    assert.equal(manifest.entryCount, 3);
    assert.equal(manifest.totalAttachments, 2);
    assert.equal(manifest.exportedAttachments, 1);
    assert.equal(manifest.attachmentFailures.length, 1);
    assert.equal(
      manifest.attachmentFailures[0].attachmentId,
      unavailableRemoteAttachment.id
    );

    // Ensure duplicate titles produced distinct Markdown filenames
    const mdFiles = filePaths.filter(
      (p) => p.startsWith("memora-export/entries/") && p.endsWith(".md")
    );
    assert.equal(mdFiles.length, 3);

    // Check Markdown content & frontmatter
    const entry1Manifest = manifest.entries.find((e) => e.id === entry1.id)!;
    const entry1Md = await loadedZip
      .file(`memora-export/${entry1Manifest.filePath}`)!
      .async("string");
    assert.ok(entry1Md.includes('title: "Forest Walk"'));
    assert.ok(entry1Md.includes('location: "Cascade Ridge"'));
    assert.ok(entry1Md.includes("## Morning Trail"));
    assert.ok(
      entry1Md.includes(
        `../attachments/${entry1.id}/${localAttachment.id}.webp`
      )
    );

    // Check binary attachment bytes match original Blob byte-for-byte
    const exportedBytes = await loadedZip
      .file(
        `memora-export/attachments/${entry1.id}/${localAttachment.id}.webp`
      )!
      .async("uint8array");
    assert.deepEqual(exportedBytes, fakeWebpBytes);

    // 2. Date-range & tag-filtered exports
    const decOnly = await buildZipArchiveFromData({
      entries: [entry1, entry2, entry3],
      attachments: [localAttachment],
      options: {
        scope: "date_range",
        dateFrom: "2026-12-01",
        dateTo: "2026-12-31",
        includeAttachments: false,
      },
    });
    assert.equal(decOnly.manifest.entryCount, 2);
    assert.equal(decOnly.manifest.totalAttachments, 0);

    const natureOnly = await buildZipArchiveFromData({
      entries: [entry1, entry2, entry3],
      attachments: [localAttachment],
      options: {
        scope: "tags",
        tags: ["nature"],
        includeAttachments: true,
      },
    });
    assert.equal(natureOnly.manifest.entryCount, 1);
    assert.equal(natureOnly.manifest.exportedAttachments, 1);
  });
});
