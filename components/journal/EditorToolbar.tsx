"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import {
  Bold,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  List,
  Redo2,
  Undo2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { MAX_ATTACHMENTS_PER_ENTRY } from "@/lib/db/schema";

interface EditorToolbarProps {
  editor: Editor | null;
  attachmentCount: number;
  isUploadingImage: boolean;
  onTriggerImageUpload: () => void;
}

interface ToolbarButtonProps {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function ToolbarButton({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: ToolbarButtonProps) {
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn(
        "inline-flex size-11 sm:size-9 shrink-0 items-center justify-center rounded-md border border-transparent text-text-secondary transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4",
        active
          ? "border-primary/25 bg-accent text-accent-foreground"
          : "hover:bg-surface-hover hover:text-foreground"
      )}
    >
      {children}
    </button>
  );
}

export function EditorToolbar({
  editor,
  attachmentCount,
  isUploadingImage,
  onTriggerImageUpload,
}: EditorToolbarProps) {
  const editorState = useEditorState({
    editor,
    selector: (ctx) => {
      const ed = ctx.editor;
      if (!ed) {
        return {
          bold: false,
          italic: false,
          heading2: false,
          heading3: false,
          bulletList: false,
          canUndo: false,
          canRedo: false,
        };
      }
      return {
        bold: ed.isActive("bold"),
        italic: ed.isActive("italic"),
        heading2: ed.isActive("heading", { level: 2 }),
        heading3: ed.isActive("heading", { level: 3 }),
        bulletList: ed.isActive("bulletList"),
        canUndo: ed.can().undo(),
        canRedo: ed.can().redo(),
      };
    },
  });

  const maxPhotosReached = attachmentCount >= MAX_ATTACHMENTS_PER_ENTRY;

  return (
    <div
      role="toolbar"
      aria-label="Text formatting and photo attachments"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/45 px-2 py-1.5"
    >
      <div className="flex flex-wrap items-center gap-0.5">
        <ToolbarButton
          label="Bold"
          active={editorState?.bold ?? false}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold aria-hidden="true" />
        </ToolbarButton>

        <ToolbarButton
          label="Italic"
          active={editorState?.italic ?? false}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic aria-hidden="true" />
        </ToolbarButton>

        <span
          aria-hidden="true"
          className="mx-1 h-5 w-px bg-border"
        />

        <ToolbarButton
          label="Heading 2"
          active={editorState?.heading2 ?? false}
          disabled={!editor}
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 2 }).run()
          }
        >
          <Heading2 aria-hidden="true" />
        </ToolbarButton>

        <ToolbarButton
          label="Heading 3"
          active={editorState?.heading3 ?? false}
          disabled={!editor}
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 3 }).run()
          }
        >
          <Heading3 aria-hidden="true" />
        </ToolbarButton>

        <ToolbarButton
          label="Bullet list"
          active={editorState?.bulletList ?? false}
          disabled={!editor}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List aria-hidden="true" />
        </ToolbarButton>

        <span
          aria-hidden="true"
          className="mx-1 h-5 w-px bg-border"
        />

        <ToolbarButton
          label="Undo"
          disabled={!editor || !editorState?.canUndo}
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 aria-hidden="true" />
        </ToolbarButton>

        <ToolbarButton
          label="Redo"
          disabled={!editor || !editorState?.canRedo}
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo2 aria-hidden="true" />
        </ToolbarButton>
      </div>

      <button
        type="button"
        onClick={onTriggerImageUpload}
        disabled={maxPhotosReached || isUploadingImage}
        aria-label={
          maxPhotosReached
            ? `Maximum of ${MAX_ATTACHMENTS_PER_ENTRY} photos reached`
            : "Attach photos"
        }
        className={cn(
          "inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-text-secondary transition-colors outline-none hover:border-border-strong hover:bg-surface-hover hover:text-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50"
        )}
      >
        <ImagePlus className="size-4 shrink-0" aria-hidden="true" />
        <span>
          {isUploadingImage
            ? "Compressing..."
            : `Add photo (${attachmentCount}/${MAX_ATTACHMENTS_PER_ENTRY})`}
        </span>
      </button>
    </div>
  );
}
