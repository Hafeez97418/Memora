"use client";

import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowLeft, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { SyncStatus } from "./SyncStatus";

export function DraftEditorPreview() {
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const hydrated = useHydrated();
  const dateLabel = hydrated
    ? format(new Date(), "EEEE, MMMM d, yyyy")
    : "\u00A0";

  const wordCount = React.useMemo(() => {
    const trimmed = body.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  }, [body]);

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
      {/* Top quiet utility bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          render={<Link href="/dashboard" />}
          nativeButton={false}
          variant="ghost"
          size="sm"
          className="-ml-2 text-text-secondary"
        >
          <ArrowLeft data-icon="inline-start" />
          Back to dashboard
        </Button>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text-secondary">
            <Lock className="size-3.5 shrink-0" aria-hidden="true" />
            Private — Only Me
          </span>
          <SyncStatus status="saved_locally" />
        </div>
      </div>

      {/* Warm paper writing sheet */}
      <div className="flex flex-col gap-5 rounded-[10px] border border-border bg-surface p-5 sm:p-8 lg:p-10">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-medium text-text-secondary">
          <span suppressHydrationWarning>{dateLabel}</span>
          <span className="text-xs text-text-muted">
            {wordCount} {wordCount === 1 ? "word" : "words"}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="entry-title" className="sr-only">
            Entry title
          </label>
          <input
            id="entry-title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Untitled entry"
            className="w-full border-0 bg-transparent font-serif text-[26px] leading-tight font-normal text-foreground placeholder:text-text-muted/70 focus:outline-none sm:text-[32px]"
          />
        </div>

        <Separator />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="entry-body" className="sr-only">
            Journal entry content
          </label>
          <textarea
            id="entry-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={12}
            placeholder="Write freely. Rich-text formatting, automatic IndexedDB saving, and local photo attachments will connect here in Phase 3."
            className="w-full resize-y border-0 bg-transparent text-[17px] leading-[1.7] text-foreground placeholder:text-text-muted/75 focus:outline-none"
          />
        </div>
      </div>

      <p className="text-xs leading-relaxed text-text-muted">
        Phase 2 UI preview: entries typed on this screen are not persisted yet.
        Offline IndexedDB storage and the Tiptap rich-text editor are scheduled
        for Phase 3.
      </p>
    </div>
  );
}
