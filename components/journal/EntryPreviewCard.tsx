import Image from "next/image";
import Link from "next/link";
import { Lock, User, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { JournalEntry } from "@/lib/types/journal";
import { formatEntryDate, formatLastEdited } from "@/lib/utils/date";
import { isCloudinarySecureUrl } from "@/lib/cloudinary/delivery";
import { SyncStatus } from "./SyncStatus";

interface EntryPreviewCardProps {
  entry: JournalEntry;
  className?: string;
}

export function EntryPreviewCard({ entry, className }: EntryPreviewCardProps) {
  const formattedDate = formatEntryDate(entry.entryDate);
  const lastEdited = formatLastEdited(entry.lastEditedAt);
  const hasTags = Boolean(entry.tags && entry.tags.length > 0);
  const hasThumbnail = Boolean(entry.thumbnailUrl);

  return (
    <article className={cn("min-w-0", className)}>
      <Link
        href={`/journal/${entry.id}`}
        className="group block rounded-[10px] border border-border bg-surface p-4 transition-colors duration-150 outline-none hover:border-border-strong hover:bg-surface-hover/40 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/40 sm:p-5"
      >
        {/* Top metadata row: date, last edited, visibility, sync state */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-5">
            <time
              dateTime={entry.entryDate}
              className="font-medium text-text-secondary"
            >
              {formattedDate}
            </time>

            {lastEdited && (
              <>
                <span aria-hidden="true" className="text-border-strong">
                  &middot;
                </span>
                <span className="text-xs text-text-muted">
                  Edited {lastEdited}
                </span>
              </>
            )}

            <span aria-hidden="true" className="text-border-strong">
              &middot;
            </span>

            {entry.visibility === "private" ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-text-muted">
                <Lock className="size-3 shrink-0" aria-hidden="true" />
                <span>Private</span>
              </span>
            ) : (
              <>
                <span className="inline-flex min-w-0 items-center gap-1 text-xs font-medium text-accent-soft-text">
                  <Users className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-[160px] sm:max-w-[220px]">
                    {entry.timelineName ?? "Shared timeline"}
                  </span>
                </span>
                {entry.authorName && (
                  <>
                    <span aria-hidden="true" className="text-border-strong">
                      &middot;
                    </span>
                    <span
                      aria-label={`Written by ${entry.authorName}`}
                      className="inline-flex min-w-0 items-center gap-1 rounded-full bg-secondary/75 px-2 py-0.5 text-xs font-medium text-text-secondary"
                    >
                      <User className="size-3 shrink-0 text-text-muted" aria-hidden="true" />
                      <span className="truncate max-w-[140px] sm:max-w-[180px]">
                        {entry.authorName}
                      </span>
                    </span>
                  </>
                )}
              </>
            )}
          </div>

          <SyncStatus status={entry.syncStatus} />
        </div>

        {/* Main content & optional restrained photo thumbnail */}
        <div
          className={cn(
            "mt-3 flex flex-col gap-4",
            hasThumbnail && "sm:flex-row sm:items-start sm:justify-between sm:gap-5"
          )}
        >
          <div className="flex min-w-0 flex-1 flex-col">
            <h3 className="font-sans text-[18px] leading-[1.35] font-semibold tracking-[-0.01em] text-foreground transition-colors group-hover:text-primary line-clamp-2 break-words sm:text-[19px]">
              {entry.title}
            </h3>

            <p className="mt-2 text-[15px] leading-[1.6] text-text-secondary line-clamp-3 break-words">
              {entry.excerpt}
            </p>

            {hasTags && (
              <div
                aria-label="Entry tags"
                className="mt-3.5 flex flex-wrap items-center gap-1.5"
              >
                {entry.tags!.map((tag) => (
                  <Badge key={tag} variant="secondary">
                    #{tag}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          {hasThumbnail && entry.thumbnailUrl && (
            <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden rounded-lg border border-border/80 bg-secondary sm:h-[96px] sm:w-[128px] sm:aspect-auto">
              {entry.thumbnailUrl.startsWith("data:") ||
              entry.thumbnailUrl.startsWith("blob:") ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={entry.thumbnailUrl}
                  alt={
                    entry.thumbnailAlt ?? `Photograph attached to ${entry.title}`
                  }
                  className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
              ) : (
                <Image
                  src={entry.thumbnailUrl}
                  alt={
                    entry.thumbnailAlt ?? `Photograph attached to ${entry.title}`
                  }
                  fill
                  unoptimized={isCloudinarySecureUrl(entry.thumbnailUrl)}
                  sizes="(max-width: 639px) 100vw, 128px"
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
              )}
            </div>
          )}
        </div>
      </Link>
    </article>
  );
}
