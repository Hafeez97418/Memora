import type { Metadata } from "next";
import { Lock, Users } from "lucide-react";
import {
  MOCK_JOURNAL_ENTRIES,
  MOCK_SHARED_TIMELINES,
} from "@/lib/mock-entries";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { EntryPreviewCard } from "@/components/journal/EntryPreviewCard";

export const metadata: Metadata = {
  title: "Shared Timelines",
};

const ROLE_DESCRIPTIONS: Record<string, string> = {
  Owner: "Can write entries, manage members, and change invite permissions.",
  Contributor: "Can add and edit their own entries in this shared timeline.",
  Viewer: "Can read shared entries in this timeline without making edits.",
};

export default function SharedTimelinesPage() {
  const sharedEntries = MOCK_JOURNAL_ENTRIES.filter(
    (entry) => entry.visibility === "shared"
  );

  return (
    <div className="flex flex-col gap-9">
      <header className="flex flex-col gap-2">
        <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[34px]">
          Shared timelines
        </h1>
        <p className="max-w-xl text-[15px] leading-relaxed text-text-secondary">
          Your personal journal is always private by default. Only entries you
          explicitly place in a shared timeline are visible to invited people.
        </p>
      </header>

      <div className="flex items-start gap-3 rounded-[10px] border border-border bg-surface p-4 text-sm text-text-secondary">
        <Lock
          className="mt-0.5 size-4 shrink-0 text-primary"
          aria-hidden="true"
        />
        <p className="leading-relaxed">
          <strong className="font-medium text-foreground">
            Private by default:
          </strong>{" "}
          Shared timelines never pull in personal entries automatically.
          Collaboration invites and role management will connect in Phase 9.
        </p>
      </div>

      <section aria-labelledby="timelines-list-heading" className="flex flex-col gap-4">
        <h2
          id="timelines-list-heading"
          className="font-serif text-[22px] font-medium text-foreground"
        >
          Your timelines
        </h2>

        <div className="flex flex-col gap-3.5">
          {MOCK_SHARED_TIMELINES.map((timeline) => (
            <div
              key={timeline.id}
              className="flex flex-col gap-3 rounded-[10px] border border-border bg-surface p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Users
                    className="size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <h3 className="font-sans text-[18px] font-semibold text-foreground">
                    {timeline.name}
                  </h3>
                </div>
                <Badge
                  variant={timeline.role === "Viewer" ? "secondary" : "accent"}
                >
                  {timeline.role}
                </Badge>
              </div>

              <p className="text-[15px] leading-relaxed text-text-secondary">
                {timeline.description}
              </p>

              <p className="text-xs leading-relaxed text-text-muted">
                {ROLE_DESCRIPTIONS[timeline.role]}
              </p>

              <Separator />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                <span>Members: {timeline.members.join(", ")}</span>
                <span>
                  {timeline.entryCount} entries &middot; Updated{" "}
                  {timeline.lastActivity}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <Separator />

      <section aria-labelledby="recent-shared-heading" className="flex flex-col gap-4">
        <h2
          id="recent-shared-heading"
          className="font-serif text-[22px] font-medium text-foreground"
        >
          Recent shared entries
        </h2>
        <div className="flex flex-col gap-3.5">
          {sharedEntries.map((entry) => (
            <EntryPreviewCard key={entry.id} entry={entry} />
          ))}
        </div>
      </section>
    </div>
  );
}
