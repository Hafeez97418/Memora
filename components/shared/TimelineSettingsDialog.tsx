"use client";

import * as React from "react";
import {
  Check,
  Copy,
  Loader2,
  MailPlus,
  Settings2,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react";
import type { LocalTimelineRecord } from "@/lib/types/journal";
import type {
  CreatedInvitationDto,
  TimelineInvitationDto,
  TimelineMemberDto,
} from "@/lib/services/collaboration-service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface TimelineSettingsDialogProps {
  timeline: LocalTimelineRecord;
  onUpdated: () => Promise<void>;
  onDeleted?: () => void;
}

export function TimelineSettingsDialog({
  timeline,
  onUpdated,
  onDeleted,
}: TimelineSettingsDialogProps) {
  const isOwner = timeline.role === "owner" && !timeline.access_revoked;

  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState(timeline.title);
  const [description, setDescription] = React.useState(
    timeline.description ?? ""
  );
  const [members, setMembers] = React.useState<TimelineMemberDto[]>([]);
  const [invitations, setInvitations] = React.useState<TimelineInvitationDto[]>(
    []
  );
  const [isLoadingDetails, setIsLoadingDetails] = React.useState(false);

  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<"contributor" | "viewer">(
    "contributor"
  );
  const [latestInviteLink, setLatestInviteLink] = React.useState<string | null>(
    null
  );
  const [copiedLink, setCopiedLink] = React.useState(false);

  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const loadDetails = React.useCallback(async () => {
    setIsLoadingDetails(true);
    setError(null);
    try {
      const requests: Promise<Response>[] = [
        fetch(`/api/timelines/${encodeURIComponent(timeline.id)}/members`, {
          credentials: "same-origin",
          cache: "no-store",
        }),
      ];
      if (isOwner) {
        requests.push(
          fetch(
            `/api/timelines/${encodeURIComponent(timeline.id)}/invitations`,
            {
              credentials: "same-origin",
              cache: "no-store",
            }
          )
        );
      }

      const [membersRes, invRes] = await Promise.all(requests);
      if (membersRes.ok) {
        const body = (await membersRes.json()) as {
          members?: TimelineMemberDto[];
        };
        setMembers(body.members ?? []);
      }
      if (invRes && invRes.ok) {
        const body = (await invRes.json()) as {
          invitations?: TimelineInvitationDto[];
        };
        setInvitations(body.invitations ?? []);
      }
    } catch {
      setError("Could not load live membership details. Check your connection.");
    } finally {
      setIsLoadingDetails(false);
    }
  }, [timeline.id, isOwner]);

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      if (nextOpen) {
        setTitle(timeline.title);
        setDescription(timeline.description ?? "");
        setLatestInviteLink(null);
        setNotice(null);
        setError(null);
        void loadDetails();
      }
    },
    [timeline.title, timeline.description, loadDetails]
  );

  const handleSaveDetails = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isOwner) return;
    setBusyAction("save");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/timelines/${encodeURIComponent(timeline.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim() || null,
          }),
        }
      );
      const body = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        throw new Error(body.error?.message || "Could not update timeline.");
      }
      setNotice("Timeline details saved.");
      await onUpdated();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update timeline."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isOwner) return;
    setBusyAction("invite");
    setError(null);
    setNotice(null);
    setLatestInviteLink(null);
    try {
      const res = await fetch(
        `/api/timelines/${encodeURIComponent(timeline.id)}/invitations`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            email: inviteEmail.trim(),
            role: inviteRole,
          }),
        }
      );
      const body = (await res.json()) as {
        invitation?: CreatedInvitationDto;
        error?: { message?: string };
      };
      if (!res.ok || !body.invitation) {
        throw new Error(
          body.error?.message || "Could not create invitation."
        );
      }

      const fullUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}${body.invitation.invitePath}`
          : body.invitation.invitePath;
      setLatestInviteLink(fullUrl);
      setInviteEmail("");
      setNotice(
        `Invitation created for ${body.invitation.inviteeEmail} as ${body.invitation.role}.`
      );
      await loadDetails();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create invitation."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevokeInvitation = async (invitationId: string) => {
    setBusyAction(`revoke-${invitationId}`);
    setError(null);
    try {
      const res = await fetch(
        `/api/timelines/${encodeURIComponent(timeline.id)}/invitations/${encodeURIComponent(invitationId)}`,
        { method: "DELETE", credentials: "same-origin" }
      );
      if (!res.ok) {
        const body = (await res.json()) as { error?: { message?: string } };
        throw new Error(body.error?.message || "Could not revoke invitation.");
      }
      setNotice("Invitation revoked.");
      await loadDetails();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not revoke invitation."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleChangeRole = async (
    userId: string,
    nextRole: "contributor" | "viewer"
  ) => {
    setBusyAction(`role-${userId}`);
    setError(null);
    try {
      const res = await fetch(
        `/api/timelines/${encodeURIComponent(timeline.id)}/members/${encodeURIComponent(userId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ role: nextRole }),
        }
      );
      if (!res.ok) {
        const body = (await res.json()) as { error?: { message?: string } };
        throw new Error(body.error?.message || "Could not change role.");
      }
      setNotice(`Member role updated to ${nextRole}.`);
      await loadDetails();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change role.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    setBusyAction(`remove-${userId}`);
    setError(null);
    try {
      const res = await fetch(
        `/api/timelines/${encodeURIComponent(timeline.id)}/members/${encodeURIComponent(userId)}`,
        { method: "DELETE", credentials: "same-origin" }
      );
      if (!res.ok) {
        const body = (await res.json()) as { error?: { message?: string } };
        throw new Error(body.error?.message || "Could not remove member.");
      }
      setNotice("Member removed from timeline.");
      await Promise.all([loadDetails(), onUpdated()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove member.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteTimeline = async () => {
    setBusyAction("delete-timeline");
    setError(null);
    try {
      const res = await fetch(
        `/api/timelines/${encodeURIComponent(timeline.id)}`,
        { method: "DELETE", credentials: "same-origin" }
      );
      if (!res.ok) {
        const body = (await res.json()) as { error?: { message?: string } };
        throw new Error(body.error?.message || "Could not delete timeline.");
      }
      setOpen(false);
      await onUpdated();
      onDeleted?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not delete timeline."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyLink = async () => {
    if (!latestInviteLink || typeof navigator === "undefined") return;
    try {
      await navigator.clipboard.writeText(latestInviteLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const pendingOnly = invitations.filter((inv) => inv.status === "pending");

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={<Button type="button" variant="outline" size="sm" />}
      >
        {isOwner ? (
          <Settings2 data-icon="inline-start" />
        ) : (
          <Users data-icon="inline-start" />
        )}
        <span>{isOwner ? "Manage" : "Members"}</span>
      </DialogTrigger>

      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-medium">
            {timeline.title}
          </DialogTitle>
          <DialogDescription>
            {isOwner
              ? "Manage timeline details, invite collaborators, and control Contributor or Viewer permissions."
              : `You have ${timeline.role} access to this shared timeline.`}
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-status-failed-soft px-3.5 py-2.5 text-xs text-status-failed"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="rounded-lg border border-primary/25 bg-accent/60 px-3.5 py-2.5 text-xs text-accent-foreground"
          >
            {notice}
          </div>
        )}

        {/* Owner: Edit timeline details */}
        {isOwner && (
          <form onSubmit={handleSaveDetails} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`tl-title-${timeline.id}`}
                className="text-xs font-medium text-text-secondary"
              >
                Timeline name
              </label>
              <Input
                id={`tl-title-${timeline.id}`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                required
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor={`tl-desc-${timeline.id}`}
                className="text-xs font-medium text-text-secondary"
              >
                Description (optional)
              </label>
              <Input
                id={`tl-desc-${timeline.id}`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Shared family trip, reading log, project journal…"
                maxLength={500}
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={!title.trim() || busyAction === "save"}
              >
                {busyAction === "save" && (
                  <Loader2
                    className="motion-safe:animate-spin"
                    data-icon="inline-start"
                  />
                )}
                <span>Save details</span>
              </Button>
            </div>
          </form>
        )}

        {isOwner && <Separator />}

        {/* Owner: Invite member */}
        {isOwner && (
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-medium text-foreground">
              Invite a collaborator
            </h3>
            <form
              onSubmit={handleInvite}
              className="flex flex-col gap-2 sm:flex-row sm:items-center"
            >
              <Input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="collaborator@example.com"
                aria-label="Collaborator email address"
                required
                className="flex-1"
              />
              <select
                value={inviteRole}
                onChange={(e) =>
                  setInviteRole(e.target.value as "contributor" | "viewer")
                }
                aria-label="Invited role"
                className="min-h-10 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
              >
                <option value="contributor">Contributor</option>
                <option value="viewer">Viewer (read-only)</option>
              </select>
              <Button
                type="submit"
                disabled={!inviteEmail.trim() || busyAction === "invite"}
              >
                <MailPlus data-icon="inline-start" />
                <span>Invite</span>
              </Button>
            </form>

            {latestInviteLink && (
              <div className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-accent/45 p-3 text-xs">
                <p className="font-medium text-foreground">
                  Share this one-time invitation link (valid for 7 days):
                </p>
                <p className="text-text-secondary">
                  Email delivery is not configured in this environment — share
                  this link directly with the invited person, or they can accept
                  from their Shared Timelines page after signing in.
                </p>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded bg-surface px-2 py-1.5 text-[11px] text-foreground">
                    {latestInviteLink}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleCopyLink()}
                  >
                    {copiedLink ? (
                      <Check data-icon="inline-start" />
                    ) : (
                      <Copy data-icon="inline-start" />
                    )}
                    <span>{copiedLink ? "Copied" : "Copy"}</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        <Separator />

        {/* Members list */}
        <div className="flex flex-col gap-2.5">
          <h3 className="text-sm font-medium text-foreground">
            Members ({members.length})
          </h3>
          {isLoadingDetails ? (
            <p className="text-xs text-text-muted">Loading members…</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
              {members.map((member) => (
                <li
                  key={member.userId}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">
                      {member.displayName || member.email}
                    </span>
                    <span className="truncate text-xs text-text-muted">
                      {member.email}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {member.isOwner || !isOwner ? (
                      <Badge variant={member.isOwner ? "accent" : "secondary"}>
                        {member.role}
                      </Badge>
                    ) : (
                      <>
                        <select
                          value={member.role}
                          disabled={busyAction === `role-${member.userId}`}
                          aria-label={`Change role for ${member.email}`}
                          onChange={(e) =>
                            void handleChangeRole(
                              member.userId,
                              e.target.value as "contributor" | "viewer"
                            )
                          }
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                        >
                          <option value="contributor">Contributor</option>
                          <option value="viewer">Viewer</option>
                        </select>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          disabled={busyAction === `remove-${member.userId}`}
                          aria-label={`Remove ${member.email}`}
                          className="text-text-muted hover:bg-status-failed-soft hover:text-destructive"
                          onClick={() => void handleRemoveMember(member.userId)}
                        >
                          <UserMinus />
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Owner: Pending invitations */}
        {isOwner && pendingOnly.length > 0 && (
          <div className="flex flex-col gap-2.5">
            <h3 className="text-sm font-medium text-foreground">
              Pending invitations ({pendingOnly.length})
            </h3>
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
              {pendingOnly.map((inv) => (
                <li
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">
                      {inv.inviteeEmail}
                    </span>
                    <span className="text-xs text-text-muted">
                      Invited as {inv.role}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busyAction === `revoke-${inv.id}`}
                    className="text-destructive hover:bg-status-failed-soft"
                    onClick={() => void handleRevokeInvitation(inv.id)}
                  >
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Owner: Delete shared timeline */}
        {isOwner && (
          <>
            <Separator />
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground">
                  Delete shared timeline
                </span>
                <span className="text-xs text-text-muted">
                  Soft-deletes the shared timeline and revokes pending invites.
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busyAction === "delete-timeline"}
                className="border-destructive/30 text-destructive hover:bg-status-failed-soft"
                onClick={() => void handleDeleteTimeline()}
              >
                <Trash2 data-icon="inline-start" />
                <span>Delete</span>
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
