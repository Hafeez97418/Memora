"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  Eye,
  LogIn,
  LogOut,
  PenLine,
  Users,
  X,
} from "lucide-react";
import type { InvitationPreviewDto } from "@/lib/services/collaboration-service";
import { MemoraBrand } from "@/components/layout/MemoraBrand";
import { useUserSession } from "@/components/auth/UserSessionProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

function formatRoleLabel(role: string): string {
  if (role === "contributor") return "Contributor";
  if (role === "viewer") return "Viewer";
  return "Owner";
}

function formatRolePermissionSummary(role: string): string {
  if (role === "contributor") {
    return "As a Contributor, you can read all entries in this timeline, create new entries, and edit or delete your own entries.";
  }
  return "As a Viewer, you have read-only access to entries and attachments in this timeline.";
}

function formatIsoDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function selectionStorageKey(scope: string): string {
  return `memora_selected_timeline_v1:${scope}`;
}

export function InvitationAcceptView({ token }: { token: string }) {
  const router = useRouter();
  const {
    user,
    status: authStatus,
    isOnlineAuthenticated,
    storageScope,
    signOut,
  } = useUserSession();

  const [invitation, setInvitation] =
    React.useState<InvitationPreviewDto | null>(null);
  const [loadedToken, setLoadedToken] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [actionResult, setActionResult] = React.useState<{
    kind: "accepted" | "declined";
    timelineId?: string;
    timelineTitle?: string;
  } | null>(null);

  const isLoading = isOnlineAuthenticated && loadedToken !== token;

  React.useEffect(() => {
    if (authStatus === "loading" || !isOnlineAuthenticated) return;

    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch(
          `/api/invitations/${encodeURIComponent(token)}`,
          {
            method: "GET",
            cache: "no-store",
          }
        );
        const data = (await res.json().catch(() => null)) as {
          invitation?: InvitationPreviewDto;
          error?: string;
        } | null;

        if (cancelled) return;

        if (!res.ok || !data?.invitation) {
          setInvitation(null);
          setErrorMessage(
            data?.error ??
              "This invitation link is invalid or could not be found."
          );
          return;
        }

        setErrorMessage(null);
        setInvitation(data.invitation);
      } catch {
        if (!cancelled) {
          setErrorMessage(
            "Unable to load invitation details. Check your internet connection and try again."
          );
        }
      } finally {
        if (!cancelled) {
          setLoadedToken(token);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authStatus, isOnlineAuthenticated, token]);

  const handleAccept = async () => {
    if (!invitation) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/invitations/${encodeURIComponent(token)}/accept`,
        {
          method: "POST",
          cache: "no-store",
        }
      );
      const data = (await res.json().catch(() => null)) as {
        timelineId?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        setErrorMessage(data?.error ?? "Could not accept this invitation.");
        return;
      }

      const joinedTimelineId = data?.timelineId ?? invitation.timelineId;
      try {
        window.localStorage.setItem(
          selectionStorageKey(storageScope),
          joinedTimelineId
        );
      } catch {
        // Ignore storage quota errors
      }

      setActionResult({
        kind: "accepted",
        timelineId: joinedTimelineId,
        timelineTitle: invitation.timelineTitle,
      });

      router.push("/journal");
    } catch {
      setErrorMessage(
        "Network error while accepting invitation. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDecline = async () => {
    if (!invitation) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/invitations/${encodeURIComponent(token)}/decline`,
        {
          method: "POST",
          cache: "no-store",
        }
      );
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setErrorMessage(data?.error ?? "Could not decline this invitation.");
        return;
      }

      setActionResult({
        kind: "declined",
        timelineTitle: invitation.timelineTitle,
      });
    } catch {
      setErrorMessage(
        "Network error while declining invitation. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const loginHref = `/login?callbackUrl=${encodeURIComponent(`/invitations/${token}`)}`;

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-background px-4 py-10">
      <div className="flex w-full max-w-[500px] flex-col gap-6">
        <div className="flex justify-center">
          <MemoraBrand />
        </div>

        <section
          aria-labelledby="invitation-heading"
          className="flex flex-col gap-5 rounded-[10px] border border-border bg-surface p-6 sm:p-8"
        >
          {authStatus === "loading" || isLoading ? (
            <div className="flex flex-col gap-3 py-4 text-center">
              <p className="text-sm text-text-secondary">
                Loading invitation details…
              </p>
            </div>
          ) : !isOnlineAuthenticated ? (
            <>
              <header className="flex flex-col gap-2 text-center">
                <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-accent text-primary">
                  <Users className="size-5" aria-hidden="true" />
                </div>
                <h1
                  id="invitation-heading"
                  className="font-serif text-[26px] leading-tight font-normal tracking-[-0.015em] text-foreground"
                >
                  Shared timeline invitation
                </h1>
                <p className="text-sm leading-relaxed text-text-secondary">
                  Sign in with Google using the invited email address to review
                  and respond to this invitation.
                </p>
              </header>

              <Button
                render={<Link href={loginHref} />}
                nativeButton={false}
                className="w-full"
              >
                <LogIn data-icon="inline-start" />
                <span>Sign in with Google to continue</span>
              </Button>

              <div className="flex justify-center">
                <Link
                  href="/dashboard"
                  className="text-xs font-medium text-text-secondary hover:text-foreground"
                >
                  Return to workspace
                </Link>
              </div>
            </>
          ) : actionResult?.kind === "accepted" ? (
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="flex size-11 items-center justify-center rounded-full bg-status-synced-soft text-status-synced">
                <Check className="size-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1">
                <h1
                  id="invitation-heading"
                  className="font-serif text-2xl font-normal text-foreground"
                >
                  Joined {actionResult.timelineTitle}
                </h1>
                <p className="text-sm text-text-secondary">
                  Opening your shared timeline now…
                </p>
              </div>
              <Button
                render={<Link href="/journal" />}
                nativeButton={false}
                className="w-full"
              >
                <span>Open timeline</span>
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          ) : actionResult?.kind === "declined" ? (
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="flex size-11 items-center justify-center rounded-full bg-secondary text-text-secondary">
                <X className="size-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1">
                <h1
                  id="invitation-heading"
                  className="font-serif text-2xl font-normal text-foreground"
                >
                  Invitation declined
                </h1>
                <p className="text-sm text-text-secondary">
                  You declined the invitation to{" "}
                  <strong className="font-medium text-foreground">
                    {actionResult.timelineTitle}
                  </strong>
                  . Your personal journal remains untouched.
                </p>
              </div>
              <Button
                render={<Link href="/shared" />}
                nativeButton={false}
                variant="outline"
                className="w-full"
              >
                <span>Go to Shared Timelines</span>
              </Button>
            </div>
          ) : !invitation ? (
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="flex size-11 items-center justify-center rounded-full bg-status-failed-soft text-status-failed">
                <AlertCircle className="size-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1">
                <h1
                  id="invitation-heading"
                  className="font-serif text-2xl font-normal text-foreground"
                >
                  Invitation unavailable
                </h1>
                <p className="text-sm leading-relaxed text-text-secondary">
                  {errorMessage ??
                    "This invitation link is invalid or no longer exists."}
                </p>
              </div>
              <Button
                render={<Link href="/shared" />}
                nativeButton={false}
                variant="outline"
                className="w-full"
              >
                <span>Go to Shared Timelines</span>
              </Button>
            </div>
          ) : (
            <>
              <header className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="accent" className="gap-1">
                    {invitation.role === "contributor" ? (
                      <PenLine className="size-3" aria-hidden="true" />
                    ) : (
                      <Eye className="size-3" aria-hidden="true" />
                    )}
                    <span>{formatRoleLabel(invitation.role)} invitation</span>
                  </Badge>
                  <Badge
                    variant={
                      invitation.status === "pending"
                        ? "secondary"
                        : invitation.status === "accepted"
                          ? "accent"
                          : "destructive"
                    }
                  >
                    {invitation.status}
                  </Badge>
                </div>

                <h1
                  id="invitation-heading"
                  className="font-serif text-[26px] leading-tight font-normal tracking-[-0.015em] text-foreground"
                >
                  {invitation.timelineTitle}
                </h1>

                {invitation.timelineDescription && (
                  <p className="text-sm leading-relaxed text-text-secondary">
                    {invitation.timelineDescription}
                  </p>
                )}
              </header>

              <div className="flex flex-col gap-2 rounded-lg border border-border bg-secondary/40 p-4 text-xs leading-relaxed text-text-secondary">
                <p>
                  <strong className="font-medium text-foreground">
                    Invited by:
                  </strong>{" "}
                  {invitation.inviterName || invitation.inviterEmail}
                </p>
                <p>
                  <strong className="font-medium text-foreground">
                    Invited email:
                  </strong>{" "}
                  {invitation.inviteeEmail}
                </p>
                <p className="flex items-center gap-1.5">
                  <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Expires {formatIsoDate(invitation.expiresAt)}</span>
                </p>
                <Separator className="my-1" />
                <p>{formatRolePermissionSummary(invitation.role)}</p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-status-failed-soft px-3.5 py-2.5 text-sm text-status-failed"
                >
                  <AlertCircle
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{errorMessage}</span>
                </div>
              )}

              {invitation.status !== "pending" ? (
                <div className="flex flex-col gap-3">
                  <div className="rounded-lg border border-border bg-secondary/50 p-3.5 text-sm text-text-secondary">
                    {invitation.status === "accepted"
                      ? "This invitation has already been accepted."
                      : invitation.status === "expired"
                        ? "This invitation has expired. Ask the timeline owner to send a new one."
                        : invitation.status === "revoked"
                          ? "This invitation was revoked by the timeline owner."
                          : "This invitation was declined."}
                  </div>
                  <Button
                    render={<Link href="/shared" />}
                    nativeButton={false}
                    variant="outline"
                    className="w-full"
                  >
                    <span>Open Shared Timelines</span>
                  </Button>
                </div>
              ) : !invitation.emailMatches ? (
                <div className="flex flex-col gap-3">
                  <div
                    role="alert"
                    className="rounded-lg border border-status-pending/40 bg-status-pending-soft p-3.5 text-sm text-foreground"
                  >
                    This invitation was sent to{" "}
                    <strong>{invitation.inviteeEmail}</strong>, but you are
                    currently signed in as{" "}
                    <strong>{user?.email ?? "another account"}</strong>. Sign
                    out and sign in with the invited Google account to accept.
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void signOut()}
                      className="flex-1"
                    >
                      <LogOut data-icon="inline-start" />
                      <span>Sign out to switch account</span>
                    </Button>
                    <Button
                      render={<Link href="/shared" />}
                      nativeButton={false}
                      variant="ghost"
                    >
                      <span>Back to workspace</span>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button
                    type="button"
                    disabled={isSubmitting || !invitation.canAccept}
                    onClick={() => void handleAccept()}
                    className="flex-1"
                  >
                    <Check data-icon="inline-start" />
                    <span>
                      {isSubmitting ? "Accepting…" : "Accept invitation"}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={() => void handleDecline()}
                  >
                    <X data-icon="inline-start" />
                    <span>Decline</span>
                  </Button>
                </div>
              )}

              <div className="flex justify-center pt-1">
                <Link
                  href="/shared"
                  className="text-xs font-medium text-text-secondary hover:text-foreground"
                >
                  Go to Shared Timelines
                </Link>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
