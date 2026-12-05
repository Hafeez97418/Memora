import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock, Users } from "lucide-react";
import {
  MOCK_JOURNAL_ENTRIES,
  formatEntryDate,
  formatLastEdited,
  getEntryById,
} from "@/lib/mock-entries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SyncStatus } from "@/components/journal/SyncStatus";

export const metadata: Metadata = {
  title: "Journal Entry",
};

export function generateStaticParams() {
  return MOCK_JOURNAL_ENTRIES.map((entry) => ({ id: entry.id }));
}

async function EntryReader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const entry = getEntryById(id);

  if (!entry) {
    notFound();
  }

  const formattedDate = formatEntryDate(entry.entryDate);
  const lastEdited = formatLastEdited(entry.lastEditedAt);

  return (
    <article className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          render={<Link href="/journal" />}
          nativeButton={false}
          variant="ghost"
          size="sm"
          className="-ml-2 text-text-secondary"
        >
          <ArrowLeft data-icon="inline-start" />
          Back to journal
        </Button>

        <SyncStatus status={entry.syncStatus} />
      </div>

      <div className="flex flex-col gap-6 rounded-[10px] border border-border bg-surface p-5 sm:p-8 lg:p-10">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-text-secondary">
            <time dateTime={entry.entryDate} className="font-medium">
              {formattedDate}
            </time>

            {lastEdited && (
              <>
                <span aria-hidden="true" className="text-border-strong">
                  &middot;
                </span>
                <span className="text-text-muted">Edited {lastEdited}</span>
              </>
            )}

            <span aria-hidden="true" className="text-border-strong">
              &middot;
            </span>

            {entry.visibility === "private" ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-text-muted">
                <Lock className="size-3.5" aria-hidden="true" />
                Private — Only Me
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-accent-soft-text">
                <Users className="size-3.5" aria-hidden="true" />
                Shared in {entry.timelineName}
              </span>
            )}
          </div>

          <h1 className="font-serif text-[28px] leading-[1.22] font-normal tracking-[-0.015em] text-foreground break-words sm:text-[34px]">
            {entry.title}
          </h1>
        </header>

        {entry.thumbnailUrl && (
          <figure className="flex flex-col gap-2">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-border bg-secondary">
              <Image
                src={entry.thumbnailUrl}
                alt={entry.thumbnailAlt ?? entry.title}
                fill
                sizes="(max-width: 768px) 100vw, 640px"
                className="object-cover"
                priority
              />
            </div>
            {entry.thumbnailAlt && (
              <figcaption className="text-xs leading-relaxed text-text-muted">
                {entry.thumbnailAlt}
              </figcaption>
            )}
          </figure>
        )}

        <Separator />

        <div className="flex flex-col gap-5 text-[17px] leading-[1.72] text-foreground">
          {entry.content.map((paragraph, index) => (
            <p key={index} className="max-w-[68ch] break-words">
              {paragraph}
            </p>
          ))}
        </div>

        {entry.tags && entry.tags.length > 0 && (
          <>
            <Separator />
            <div className="flex flex-wrap items-center gap-2">
              {entry.tags.map((tag) => (
                <Badge key={tag} variant="secondary">
                  #{tag}
                </Badge>
              ))}
            </div>
          </>
        )}
      </div>
    </article>
  );
}

export default function JournalEntryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-[720px] rounded-[10px] border border-border bg-surface p-8 text-sm text-text-secondary">
          Loading entry...
        </div>
      }
    >
      <EntryReader params={params} />
    </Suspense>
  );
}
