import type { JSONContent } from "@tiptap/react";
import type { LocalJournalEntry } from "@/lib/types/journal";

function walkTiptapNode(node: JSONContent | null | undefined, parts: string[]): void {
  if (!node) return;
  if (typeof node.text === "string" && node.text.length > 0) {
    parts.push(node.text);
  }
  if (node.type === "hardBreak") {
    parts.push(" ");
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      walkTiptapNode(child, parts);
    }
    if (
      node.type === "paragraph" ||
      node.type === "heading" ||
      node.type === "listItem" ||
      node.type === "blockquote" ||
      node.type === "codeBlock"
    ) {
      parts.push(" ");
    }
  }
}

/**
 * Extracts clean plain text from a Tiptap ProseMirror JSON document.
 */
export function extractPlainTextFromTiptap(
  doc: JSONContent | null | undefined
): string {
  if (!doc) return "";
  const parts: string[] = [];
  walkTiptapNode(doc, parts);
  return parts.join("").replace(/\s+/g, " ").trim();
}

/**
 * Strips common Markdown syntax into clean searchable plain text.
 */
export function stripMarkdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```\w*\n?/g, " "))
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts searchable plain text from a `LocalJournalEntry`, combining
 * Tiptap JSON text with Markdown content while excluding private system IDs.
 */
export function extractSearchableEntryBody(entry: LocalJournalEntry): string {
  const fromJson = extractPlainTextFromTiptap(entry.body_json);
  const fromMarkdown = stripMarkdownToPlainText(entry.body_markdown || "");

  if (fromJson && fromMarkdown) {
    return fromJson.length >= fromMarkdown.length ? fromJson : fromMarkdown;
  }
  return fromJson || fromMarkdown;
}
