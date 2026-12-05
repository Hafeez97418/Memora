import Link from "next/link";
import {
  ArrowRight,
  BookText,
  Calendar,
  CloudAlert,
  HardDrive,
  Lock,
  Search,
  Users,
} from "lucide-react";
import type { JournalEntry } from "@/lib/types/journal";
import { Separator } from "@/components/ui/separator";

interface JournalQuickInfoProps {
  entries: JournalEntry[];
}

const QUICK_LINKS = [
  {
    title: "My Journal",
    description: "Read your full chronological notebook and filter by tag.",
    href: "/journal",
    icon: BookText,
  },
  {
    title: "Calendar",
    description: "Revisit entries organized quietly by month and day.",
    href: "/calendar",
    icon: Calendar,
  },
  {
    title: "Shared Timelines",
    description: "Manage private-by-default sharing and contributor roles.",
    href: "/shared",
    icon: Users,
  },
  {
    title: "Search",
    description: "Find past notes, recipes, or tags across your journal.",
    href: "/search",
    icon: Search,
  },
];

export function JournalQuickInfo({ entries }: JournalQuickInfoProps) {
  const localOnlyCount = entries.filter(
    (e) => e.syncStatus === "saved_locally"
  ).length;
  const syncingCount = entries.filter((e) => e.syncStatus === "syncing").length;
  const failedCount = entries.filter(
    (e) => e.syncStatus === "sync_failed"
  ).length;

  return (
    <section
      aria-labelledby="notebook-guide-heading"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-0.5">
        <h2
          id="notebook-guide-heading"
          className="font-serif text-[22px] leading-snug font-medium tracking-[-0.01em] text-foreground sm:text-[24px]"
        >
          Notebook guide
        </h2>
        <p className="text-sm text-text-secondary">
          Quick navigation and local synchronization overview.
        </p>
      </div>

      {/* Sync readiness strip — factual, calm, no decorative widgets */}
      <div className="flex flex-col gap-3 rounded-[10px] border border-border bg-surface p-4 sm:p-5">
        <div className="flex items-start gap-3">
          {failedCount > 0 ? (
            <CloudAlert
              className="mt-0.5 size-4 shrink-0 text-status-failed"
              aria-hidden="true"
            />
          ) : (
            <HardDrive
              className="mt-0.5 size-4 shrink-0 text-status-synced"
              aria-hidden="true"
            />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="text-sm font-medium text-foreground">
              {failedCount > 0
                ? `${failedCount} ${failedCount === 1 ? "entry needs" : "entries need"} sync attention`
                : "All journal entries are safely saved on this device"}
            </p>
            <p className="text-sm leading-relaxed text-text-secondary">
              {localOnlyCount > 0 && `${localOnlyCount} saved locally`}
              {localOnlyCount > 0 && syncingCount > 0 && " · "}
              {syncingCount > 0 && `${syncingCount} syncing`}
              {(localOnlyCount > 0 || syncingCount > 0) && failedCount > 0 && " · "}
              {failedCount > 0 && `${failedCount} sync failed`}
              {localOnlyCount === 0 && syncingCount === 0 && failedCount === 0
                ? "Everything is up to date. Writing continues uninterrupted while offline."
                : ". Local copies remain intact even when offline."}
            </p>
          </div>
        </div>

        <Separator />

        <div className="flex items-center gap-2 text-xs text-text-muted">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          <span>
            New entries default to{" "}
            <strong className="font-medium text-text-secondary">
              Private — Only Me
            </strong>{" "}
            until you deliberately assign them to a shared timeline.
          </span>
        </div>
      </div>

      {/* Quiet quick navigation rows */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {QUICK_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex min-h-11 items-start gap-3.5 rounded-[10px] border border-border bg-surface p-4 transition-colors duration-150 outline-none hover:border-border-strong hover:bg-surface-hover/40 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md bg-secondary text-text-secondary transition-colors group-hover:bg-accent group-hover:text-accent-foreground">
                <Icon className="size-[18px]" aria-hidden="true" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-medium text-foreground group-hover:text-primary transition-colors">
                    {item.title}
                  </span>
                  <ArrowRight
                    className="size-4 shrink-0 text-text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden="true"
                  />
                </div>
                <p className="text-[13px] leading-relaxed text-text-secondary">
                  {item.description}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
