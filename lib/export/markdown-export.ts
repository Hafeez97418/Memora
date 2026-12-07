import type {
  LocalEntryAttachment,
  LocalJournalEntry,
} from "@/lib/types/journal";
import { tiptapJsonToMarkdown } from "@/lib/utils/markdown";

const MIME_TO_EXT: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/bmp": "bmp",
};

export function getExtensionForMimeType(mimeType: string): string {
  const normalized = mimeType.toLowerCase().trim();
  return MIME_TO_EXT[normalized] ?? "bin";
}

export function slugifyEntryTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "untitled-entry";
}

export function buildUniqueEntryFilename(
  entry: LocalJournalEntry,
  usedFilenames: Set<string>
): string {
  const datePart = /^\d{4}-\d{2}-\d{2}$/.test(entry.entry_date)
    ? entry.entry_date
    : "undated";
  const slug = slugifyEntryTitle(entry.title);
  let candidate = `${datePart}-${slug}.md`;

  if (usedFilenames.has(candidate)) {
    const shortId = entry.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "dup";
    candidate = `${datePart}-${slug}-${shortId}.md`;
  }

  let counter = 2;
  while (usedFilenames.has(candidate)) {
    candidate = `${datePart}-${slug}-${counter}.md`;
    counter += 1;
  }

  usedFilenames.add(candidate);
  return candidate;
}

export function buildAttachmentArchiveFilename(
  attachment: LocalEntryAttachment
): string {
  const ext = getExtensionForMimeType(attachment.mime_type);
  return `${attachment.id}.${ext}`;
}

function yamlEscape(value: string): string {
  return JSON.stringify(value);
}

export interface ExportAttachmentReference {
  attachment: LocalEntryAttachment;
  relativePath: string;
  exported: boolean;
  failureReason?: string;
}

/**
 * Formats a `LocalJournalEntry` and its attachment references into a clean,
 * portable Markdown file with YAML frontmatter.
 */
export function formatEntryAsMarkdown(
  entry: LocalJournalEntry,
  attachmentRefs: ExportAttachmentReference[]
): string {
  const title = entry.title.trim() || "Untitled entry";
  const tags = entry.tags ?? [];

  const frontmatterLines: string[] = [
    "---",
    `id: ${yamlEscape(entry.id)}`,
    `title: ${yamlEscape(title)}`,
    `entry_date: ${yamlEscape(entry.entry_date)}`,
    `created_at: ${yamlEscape(entry.created_at)}`,
    `updated_at: ${yamlEscape(entry.updated_at)}`,
    `visibility: ${yamlEscape(entry.visibility ?? "private")}`,
  ];

  if (entry.location_name?.trim()) {
    frontmatterLines.push(`location: ${yamlEscape(entry.location_name.trim())}`);
  }

  if (tags.length > 0) {
    frontmatterLines.push(
      `tags: [${tags.map((tag) => yamlEscape(tag)).join(", ")}]`
    );
  } else {
    frontmatterLines.push("tags: []");
  }

  frontmatterLines.push("---");

  const bodyMarkdown =
    entry.body_markdown.trim() || tiptapJsonToMarkdown(entry.body_json).trim();

  const sections: string[] = [
    frontmatterLines.join("\n"),
    `# ${title}`,
    bodyMarkdown || "_No written content._",
  ];

  if (attachmentRefs.length > 0) {
    const attachmentLines = ["## Attachments", ""];
    for (const ref of attachmentRefs) {
      const alt = ref.attachment.alt_text?.trim() || "Journal photograph";
      if (ref.exported) {
        attachmentLines.push(
          `- ![${alt}](${ref.relativePath}) (${ref.attachment.width}x${ref.attachment.height}, ${ref.attachment.mime_type})`
        );
      } else {
        attachmentLines.push(
          `- ${alt} — _attachment binary unavailable during export (${ref.failureReason ?? "offline"})_`
        );
      }
    }
    sections.push(attachmentLines.join("\n"));
  }

  return `${sections.join("\n\n")}\n`;
}
