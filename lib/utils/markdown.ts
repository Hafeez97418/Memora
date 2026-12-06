import type { JSONContent } from "@tiptap/react";

export const EMPTY_TIPTAP_DOC: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

function renderInlineMarks(node: JSONContent): string {
  if (node.type === "hardBreak") {
    return "  \n";
  }

  let text = node.text ?? "";
  const marks = node.marks ?? [];

  for (const mark of marks) {
    if (mark.type === "code") {
      text = `\`${text}\``;
    } else if (mark.type === "bold") {
      text = `**${text}**`;
    } else if (mark.type === "italic") {
      text = `*${text}*`;
    } else if (mark.type === "strike") {
      text = `~~${text}~~`;
    }
  }

  return text;
}

function renderInlineChildren(nodes?: JSONContent[]): string {
  if (!nodes || nodes.length === 0) return "";
  return nodes.map(renderInlineMarks).join("");
}

function renderListItems(
  items: JSONContent[] | undefined,
  ordered: boolean,
  indentLevel: number
): string {
  if (!items || items.length === 0) return "";
  const indent = "  ".repeat(indentLevel);

  return items
    .map((item, idx) => {
      const marker = ordered ? `${idx + 1}. ` : "- ";
      const children = item.content ?? [];
      const parts: string[] = [];

      for (const child of children) {
        if (child.type === "paragraph") {
          parts.push(renderInlineChildren(child.content));
        } else if (child.type === "bulletList") {
          parts.push(
            "\n" + renderListItems(child.content, false, indentLevel + 1)
          );
        } else if (child.type === "orderedList") {
          parts.push(
            "\n" + renderListItems(child.content, true, indentLevel + 1)
          );
        } else {
          const rendered = renderBlockNode(child, indentLevel + 1);
          if (rendered) parts.push(rendered);
        }
      }

      return `${indent}${marker}${parts.join("\n")}`;
    })
    .join("\n");
}

function renderBlockNode(node: JSONContent, indentLevel = 0): string {
  switch (node.type) {
    case "heading": {
      const rawLevel =
        typeof node.attrs?.level === "number" ? node.attrs.level : 2;
      const level = Math.min(Math.max(rawLevel, 1), 6);
      const hashes = "#".repeat(level);
      return `${hashes} ${renderInlineChildren(node.content)}`.trimEnd();
    }
    case "paragraph": {
      return renderInlineChildren(node.content);
    }
    case "bulletList": {
      return renderListItems(node.content, false, indentLevel);
    }
    case "orderedList": {
      return renderListItems(node.content, true, indentLevel);
    }
    case "blockquote": {
      const inner = (node.content ?? [])
        .map((child) => renderBlockNode(child, indentLevel))
        .filter(Boolean)
        .join("\n\n");
      return inner
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
    }
    case "codeBlock": {
      const lang =
        typeof node.attrs?.language === "string" ? node.attrs.language : "";
      const codeText = (node.content ?? []).map((c) => c.text ?? "").join("");
      return `\`\`\`${lang}\n${codeText}\n\`\`\``;
    }
    case "horizontalRule": {
      return "---";
    }
    default: {
      if (node.content && node.content.length > 0) {
        return node.content
          .map((child) => renderBlockNode(child, indentLevel))
          .filter(Boolean)
          .join("\n\n");
      }
      return node.text ?? "";
    }
  }
}

/**
 * Converts a Tiptap ProseMirror JSON document into clean Markdown for `body_markdown`.
 */
export function tiptapJsonToMarkdown(doc: JSONContent | null | undefined): string {
  if (!doc || !doc.content || doc.content.length === 0) {
    return "";
  }

  const blocks = doc.content
    .map((node) => renderBlockNode(node))
    .filter((block) => block.trim().length > 0);

  return blocks.join("\n\n").trim();
}

/**
 * Strips common Markdown syntax to produce a readable plain-text excerpt for preview cards.
 */
export function markdownToPlainExcerpt(
  markdown: string,
  maxLength = 220
): string {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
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

  if (plain.length <= maxLength) {
    return plain;
  }

  return `${plain.slice(0, maxLength).trimEnd()}…`;
}

/**
 * Returns true if the entry has meaningful content worth persisting.
 */
export function hasEntryContent(
  title: string,
  bodyMarkdown: string,
  attachmentCount: number
): boolean {
  return (
    title.trim().length > 0 ||
    bodyMarkdown.trim().length > 0 ||
    attachmentCount > 0
  );
}
