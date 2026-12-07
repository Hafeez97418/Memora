"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, HardDrive, Lock } from "lucide-react";
import { MemoraBrand } from "@/components/layout/MemoraBrand";
import { Separator } from "@/components/ui/separator";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { useUserSession } from "./UserSessionProvider";

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  AccessDenied:
    "Sign-in was cancelled or access was denied. You can try again whenever you are ready.",
  OAuthSignin:
    "Could not begin Google sign-in. Verify your connection and try again.",
  OAuthCallback:
    "Google sign-in did not complete. Please try signing in again.",
  OAuthCallbackError:
    "Google sign-in was cancelled or failed during verification. Please try again.",
  OAuthCreateAccount:
    "Unable to link your Google account right now. Please try again.",
  OAuthAccountNotLinked:
    "This email address is associated with another sign-in method.",
  Configuration:
    "Google authentication is not fully configured on this server yet. Check AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET, and AUTH_SECRET.",
  Verification: "The authentication verification link has expired.",
  MissingCSRF:
    "Your sign-in session check expired. Please click Continue with Google again.",
  Default:
    "Authentication could not be completed. Please try again.",
};

function getFriendlyAuthError(code: string | null): string | null {
  if (!code) return null;
  return AUTH_ERROR_MESSAGES[code] ?? AUTH_ERROR_MESSAGES.Default;
}

export function LoginForm() {
  const searchParams = useSearchParams();
  const { user, isOnlineAuthenticated } = useUserSession();
  const [clientError, setClientError] = React.useState<string | null>(null);

  const errorParam = searchParams.get("error");
  const rawCallbackUrl = searchParams.get("callbackUrl") || "/dashboard";
  const callbackUrl =
    rawCallbackUrl.startsWith("/") && !rawCallbackUrl.startsWith("//")
      ? rawCallbackUrl
      : "/dashboard";
  const displayError = clientError ?? getFriendlyAuthError(errorParam);

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-background px-4 py-10">
      <div className="flex w-full max-w-[440px] flex-col gap-6">
        <div className="flex justify-center">
          <MemoraBrand />
        </div>

        <section
          aria-labelledby="login-heading"
          className="flex flex-col gap-6 rounded-[10px] border border-border bg-surface p-6 sm:p-8"
        >
          <header className="flex flex-col gap-2 text-center">
            <h1
              id="login-heading"
              className="font-serif text-[28px] leading-tight font-normal tracking-[-0.015em] text-foreground sm:text-[32px]"
            >
              Sign in to Memora
            </h1>
            <p className="text-[15px] leading-relaxed text-text-secondary">
              A quiet, private, offline-first personal journal. Sign in with
              Google to connect your account.
            </p>
          </header>

          {displayError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-status-failed-soft px-3.5 py-3 text-sm text-status-failed"
            >
              <AlertCircle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <p className="leading-snug">{displayError}</p>
            </div>
          )}

          {isOnlineAuthenticated && user ? (
            <div className="flex flex-col gap-4">
              <div className="rounded-lg border border-border bg-secondary/50 p-4 text-center text-sm text-text-secondary">
                Signed in as{" "}
                <strong className="font-medium text-foreground">
                  {user.name ?? user.email ?? "your Google account"}
                </strong>
                .
              </div>
              <Link
                href={callbackUrl}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
              >
                <span>
                  {callbackUrl.startsWith("/invitations/")
                    ? "Continue to invitation"
                    : "Open your journal"}
                </span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <GoogleSignInButton
                callbackUrl={callbackUrl}
                onError={(msg) => setClientError(msg)}
                className="w-full"
              />
            </div>
          )}

          <Separator />

          <div className="flex flex-col gap-3 text-xs leading-relaxed text-text-secondary">
            <div className="flex items-start gap-2.5">
              <Lock
                className="mt-0.5 size-3.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <p>
                Every new entry defaults to{" "}
                <strong className="font-medium text-foreground">
                  Private — Only Me
                </strong>
                . You can also add a local PIN or passphrase lock on this device
                in Settings.
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <HardDrive
                className="mt-0.5 size-3.5 shrink-0 text-status-synced"
                aria-hidden="true"
              />
              <p>
                Entries already saved on this device stay available in your
                local notebook even when offline or signed out.
              </p>
            </div>
          </div>

          <div className="flex justify-center pt-1">
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-primary transition-colors hover:bg-accent/60 hover:text-accent-hover focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <span>Return to local notebook</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
