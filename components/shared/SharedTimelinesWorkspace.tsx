"use client";

import { Lock, Users } from "lucide-react";
import { useEntries } from "@/lib/hooks/use-entries";
import { Separator } from "@/components/ui/separator";
import { EntryPreviewCard } from "@/components/journal/EntryPreviewCard";
import { EmptyState } from "@/components/dashboard/EmptyState";

export function SharedTimelinesWorkspace() {
  const { entries, isLoading } = useEntries();
  const sharedEntries = entries.filter(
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
          Collaboration invites and Contributor/Viewer permissions are scheduled
          for Phase 9.
        </p>
      </div>

      <Separator />

      <section
        aria-labelledby="recent-shared-heading"
        className="flex flex-col gap-4"
      >
        <h2
          id="recent-shared-heading"
          className="font-serif text-[22px] font-medium text-foreground"
        >
          Shared entries
        </h2>

        {isLoading ? (
          <div className="h-28 w-full rounded-[10px] border border-border bg-surface/70" />
        ) : sharedEntries.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No shared entries yet"
            description="Every entry you write stays private on this device. Shared timeline collaboration will be unlocked in Phase 9."
            actionLabel="Write a private entry"
            actionHref="/journal/new"
          />
        ) : (
          <div className="flex flex-col gap-3.5">
            {sharedEntries.map((entry) => (
              <EntryPreviewCard key={entry.id} entry={entry} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
