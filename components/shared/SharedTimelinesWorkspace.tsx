"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Loader2,
  Lock,
  Mail,
  Plus,
  Users,
  X,
} from "lucide-react";
import { useEntries } from "@/lib/hooks/use-entries";
import { useUserSession } from "@/components/auth/UserSessionProvider";
import { useOptionalSync } from "@/components/sync/SyncProvider";
import {
  PERSONAL_TIMELINE_SELECTION,
  useTimelines,
} from "@/components/timelines/TimelineProvider";
import { useOnlineStatus } from "@/lib/hooks/use-online-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EntryPreviewCard } from "@/components/journal/EntryPreviewCard";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { TimelineSettingsDialog } from "./TimelineSettingsDialog";

export function SharedTimelinesWorkspace() {
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const { isOnlineAuthenticated } = useUserSession();
  const sync = useOptionalSync();
  const {
    sharedTimelines,
    pendingInvitations,
    selectTimeline,
    refreshTimelines,
  } = useTimelines();
  const { entries, isLoading } = useEntries();

  const [createOpen, setCreateOpen] = React.useState(false);
  const [newTitle, setNewTitle] = React.useState("");
  const [newDescription, setNewDescription] = React.useState("");
  const [isCreating, setIsCreating] = React.useState(false);
  const [busyInviteId, setBusyInviteId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const sharedEntries = entries.filter(
    (entry) => entry.visibility === "shared"
  );

  const handleCreateTimeline = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/timelines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          title: newTitle.trim(),
          description: newDescription.trim() || null,
        }),
      });
      const body = (await res.json()) as {
        timeline?: { id: string; title: string };
        error?: { message?: string };
      };
      if (!res.ok || !body.timeline) {
        throw new Error(
          body.error?.message || "Could not create shared timeline."
        );
      }

      setNewTitle("");
      setNewDescription("");
      setCreateOpen(false);
      setNotice(`Created shared timeline “${body.timeline.title}”.`);
      await refreshTimelines();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create shared timeline."
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleRespondInvite = async (
    invitationId: string,
    action: "accept" | "decline"
  ) => {
    setBusyInviteId(invitationId);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/invitations/${encodeURIComponent(invitationId)}/${action}`,
        {
          method: "POST",
          credentials: "same-origin",
        }
      );
      const body = (await res.json()) as {
        timelineTitle?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(
          body.error?.message || `Could not ${action} invitation.`
        );
      }

      if (action === "accept") {
        setNotice(
          `Joined “${body.timelineTitle ?? "shared timeline"}”. Syncing entries…`
        );
        await refreshTimelines();
        await sync?.syncNow();
      } else {
        setNotice("Invitation declined.");
        await refreshTimelines();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Could not ${action} invitation.`
      );
    } finally {
      setBusyInviteId(null);
    }
  };

  return (
    <div className="flex flex-col gap-9">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-serif text-[30px] leading-[1.18] font-normal tracking-[-0.015em] text-foreground sm:text-[34px]">
            Shared timelines
          </h1>
          <p className="max-w-xl text-[15px] leading-relaxed text-text-secondary">
            Create dedicated shared timelines with Contributor or Viewer roles.
            Your personal journal always stays private by default.
          </p>
        </div>

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger
            render={
              <Button
                type="button"
                disabled={!isOnline || !isOnlineAuthenticated}
                className="w-full sm:w-auto"
              />
            }
          >
            <Plus data-icon="inline-start" />
            <span>New shared timeline</span>
          </DialogTrigger>

          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="font-serif text-xl font-medium">
                Create shared timeline
              </DialogTitle>
              <DialogDescription>
                You will become the Owner of this timeline. Your personal
                journal stays completely separate and private.
              </DialogDescription>
            </DialogHeader>

            <form
              onSubmit={handleCreateTimeline}
              className="flex flex-col gap-4"
            >
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="new-timeline-title"
                  className="text-xs font-medium text-text-secondary"
                >
                  Timeline name
                </label>
                <Input
                  id="new-timeline-title"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Summer Trip, Family Chronicle…"
                  maxLength={120}
                  required
                  disabled={isCreating}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="new-timeline-description"
                  className="text-xs font-medium text-text-secondary"
                >
                  Description (optional)
                </label>
                <Input
                  id="new-timeline-description"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Short note about what this timeline is for"
                  maxLength={500}
                  disabled={isCreating}
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={isCreating}
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={!newTitle.trim() || isCreating}
                >
                  {isCreating && (
                    <Loader2
                      className="motion-safe:animate-spin"
                      data-icon="inline-start"
                    />
                  )}
                  <span>Create timeline</span>
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-status-failed-soft px-4 py-3 text-sm text-status-failed"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-primary/25 bg-accent/60 px-4 py-3 text-sm text-accent-foreground"
        >
          {notice}
        </div>
      )}

      {!isOnline && (
        <div className="flex items-start gap-3 rounded-[10px] border border-border bg-secondary/50 p-4 text-sm text-text-secondary">
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-status-pending"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            You are offline. Previously synced shared timelines remain readable
            locally, while creating timelines, invitations, and verifying
            current permissions require a connection.
          </p>
        </div>
      )}

      {/* Pending invitations for the current user */}
      {pendingInvitations.length > 0 && (
        <section
          aria-labelledby="pending-invites-heading"
          className="flex flex-col gap-3.5"
        >
          <div className="flex items-center gap-2">
            <Mail className="size-4 text-primary" aria-hidden="true" />
            <h2
              id="pending-invites-heading"
              className="font-serif text-[22px] font-medium text-foreground"
            >
              Pending invitations ({pendingInvitations.length})
            </h2>
          </div>

          <div className="flex flex-col gap-3">
            {pendingInvitations.map((inv) => {
              const busy = busyInviteId === inv.id;
              return (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-[10px] border border-primary/30 bg-accent/35 p-4"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">
                        {inv.timelineTitle}
                      </span>
                      <Badge variant="accent">{inv.role}</Badge>
                    </div>
                    <p className="text-xs text-text-secondary">
                      Invited by {inv.inviterName || inv.inviterEmail}
                      {inv.timelineDescription
                        ? ` · ${inv.timelineDescription}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleRespondInvite(inv.id, "decline")}
                    >
                      <X data-icon="inline-start" />
                      <span>Decline</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleRespondInvite(inv.id, "accept")}
                    >
                      {busy ? (
                        <Loader2
                          className="motion-safe:animate-spin"
                          data-icon="inline-start"
                        />
                      ) : (
                        <Check data-icon="inline-start" />
                      )}
                      <span>Accept</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Owned & joined shared timelines */}
      <section
        aria-labelledby="shared-timelines-list-heading"
        className="flex flex-col gap-4"
      >
        <h2
          id="shared-timelines-list-heading"
          className="font-serif text-[22px] font-medium text-foreground"
        >
          Your shared timelines
        </h2>

        {sharedTimelines.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No shared timelines yet"
            description="Create a shared timeline to collaborate with Contributors and Viewers while keeping your personal journal private."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {sharedTimelines.map((tl) => (
              <div
                key={tl.id}
                className="flex flex-col justify-between gap-4 rounded-[10px] border border-border bg-surface p-5"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-serif text-lg font-medium text-foreground">
                      {tl.title}
                    </h3>
                    <Badge
                      variant={tl.access_revoked ? "destructive" : "accent"}
                    >
                      {tl.access_revoked ? "Access revoked" : tl.role}
                    </Badge>
                  </div>

                  {tl.description && (
                    <p className="text-sm leading-relaxed text-text-secondary">
                      {tl.description}
                    </p>
                  )}

                  {tl.access_revoked ? (
                    <p className="text-xs text-status-failed">
                      Your membership was removed. Previously synced entries
                      remain readable locally on this device, and cloud sync is
                      paused.
                    </p>
                  ) : (
                    <p className="text-xs text-text-muted">
                      {tl.member_count}{" "}
                      {tl.member_count === 1 ? "member" : "members"} ·{" "}
                      {tl.entry_count}{" "}
                      {tl.entry_count === 1 ? "entry" : "entries"}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      selectTimeline(tl.id);
                      router.push("/journal");
                    }}
                  >
                    <span>Open timeline</span>
                    <ArrowRight data-icon="inline-end" />
                  </Button>

                  {!tl.access_revoked && isOnline && isOnlineAuthenticated && (
                    <TimelineSettingsDialog
                      timeline={tl}
                      onUpdated={refreshTimelines}
                      onDeleted={() =>
                        selectTimeline(PERSONAL_TIMELINE_SELECTION)
                      }
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="flex items-start gap-3 rounded-[10px] border border-border bg-surface p-4 text-sm text-text-secondary">
        <Lock
          className="mt-0.5 size-4 shrink-0 text-primary"
          aria-hidden="true"
        />
        <p className="leading-relaxed">
          <strong className="font-medium text-foreground">
            Private by default:
          </strong>{" "}
          Personal entries never appear in shared timelines unless you
          explicitly assign them. Contributors can edit only their own entries;
          Viewers have read-only access.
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
          Recent shared entries
        </h2>

        {isLoading ? (
          <div className="h-28 w-full rounded-[10px] border border-border bg-surface/70" />
        ) : sharedEntries.length === 0 ? (
          <p className="text-sm text-text-secondary">
            No shared entries synchronized locally yet.
          </p>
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
