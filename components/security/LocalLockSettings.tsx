"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { LockCredentialMode } from "@/lib/db/database";
import {
  changeLocalLockCredential,
  disableLocalLock,
  enableLocalLock,
  INACTIVITY_TIMEOUT_OPTIONS,
  updateLocalLockPolicy,
} from "@/lib/security/local-lock";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useAppLock } from "./AppLockProvider";
import { PinInput } from "./PinInput";

type ActivePanel = "none" | "enable" | "change" | "disable";

export function LocalLockSettings() {
  const { summary, lockNow, refreshLockConfig } = useAppLock();

  const [panel, setPanel] = React.useState<ActivePanel>("none");
  const [mode, setMode] = React.useState<LockCredentialMode>("pin");
  const [currentCredential, setCurrentCredential] = React.useState("");
  const [credential, setCredential] = React.useState("");
  const [confirmCredential, setConfirmCredential] = React.useState("");

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const resetForm = () => {
    setCurrentCredential("");
    setCredential("");
    setConfirmCredential("");
    setError(null);
  };

  const openPanel = (next: ActivePanel) => {
    resetForm();
    setFeedback(null);
    setMode(summary.enabled ? summary.mode : "pin");
    setPanel(next);
  };

  const handleEnableSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    setIsSubmitting(true);

    try {
      await enableLocalLock({
        mode,
        credential,
        confirmCredential,
      });
      await refreshLockConfig({ keepUnlocked: true });
      resetForm();
      setPanel("none");
      setFeedback(
        mode === "pin"
          ? "Local 6-digit PIN lock is now enabled on this device."
          : "Local passphrase lock is now enabled on this device."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not enable local lock."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChangeSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    setIsSubmitting(true);

    try {
      await changeLocalLockCredential({
        currentCredential,
        nextMode: mode,
        nextCredential: credential,
        confirmNextCredential: confirmCredential,
      });
      await refreshLockConfig({ keepUnlocked: true });
      resetForm();
      setPanel("none");
      setFeedback("Your local device lock credential has been updated.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update your lock credential."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDisableSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    setIsSubmitting(true);

    try {
      await disableLocalLock(currentCredential);
      await refreshLockConfig({ keepUnlocked: true });
      resetForm();
      setPanel("none");
      setFeedback("Local device lock has been turned off.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not disable local lock."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTimeoutChange = async (minutes: number) => {
    setError(null);
    setFeedback(null);
    try {
      await updateLocalLockPolicy({ inactivityTimeoutMinutes: minutes });
      await refreshLockConfig({ keepUnlocked: true });
      setFeedback("Inactivity lock timeout updated.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update timeout."
      );
    }
  };

  const handleLockOnReloadToggle = async () => {
    setError(null);
    setFeedback(null);
    try {
      await updateLocalLockPolicy({ lockOnReload: !summary.lockOnReload });
      await refreshLockConfig({ keepUnlocked: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update reload lock preference."
      );
    }
  };

  return (
    <section
      id="local-lock"
      aria-labelledby="local-security-heading"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2
            id="local-security-heading"
            className="font-serif text-[22px] font-medium text-foreground"
          >
            Local device lock
          </h2>
          <p className="text-sm text-text-secondary">
            Protect access to your journal on this browser with a 6-digit PIN or
            passphrase. Works completely offline.
          </p>
        </div>

        <Badge variant={summary.enabled ? "accent" : "secondary"}>
          {summary.enabled
            ? `Enabled (${summary.mode === "pin" ? "6-digit PIN" : "Passphrase"})`
            : "Off"}
        </Badge>
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-status-synced/30 bg-status-synced-soft px-4 py-3 text-sm text-status-synced"
        >
          <CheckCircle2
            className="mt-0.5 size-4 shrink-0"
            aria-hidden="true"
          />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-status-failed-soft px-4 py-3 text-sm text-status-failed"
        >
          <AlertCircle
            className="mt-0.5 size-4 shrink-0"
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-col gap-5 rounded-[10px] border border-border bg-surface p-5">
        {!summary.enabled ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <KeyRound
                className="mt-0.5 size-4 shrink-0 text-text-muted"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1">
                <p className="text-sm font-medium text-foreground">
                  No local lock configured on this device
                </p>
                <p className="text-sm leading-relaxed text-text-secondary">
                  Add a 6-digit PIN or passphrase to lock Memora manually or
                  automatically after inactivity. Separate from Google sign-in.
                </p>
              </div>
            </div>

            {panel !== "enable" && (
              <div>
                <Button type="button" onClick={() => openPanel("enable")}>
                  <Lock data-icon="inline-start" />
                  <span>Enable local lock</span>
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <ShieldCheck
                  className="mt-0.5 size-4 shrink-0 text-status-synced"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-0.5">
                  <p className="text-sm font-medium text-foreground">
                    Device lock is active
                  </p>
                  <p className="text-xs text-text-secondary">
                    Protected with a salted PBKDF2{" "}
                    {summary.mode === "pin" ? "6-digit PIN" : "passphrase"}{" "}
                    verifier stored locally in IndexedDB.
                  </p>
                </div>
              </div>

              <Button type="button" variant="outline" onClick={lockNow}>
                <Lock data-icon="inline-start" />
                <span>Lock now</span>
              </Button>
            </div>

            <Separator />

            {/* Inactivity timeout selector */}
            <div className="flex flex-col gap-2.5">
              <span className="text-sm font-medium text-foreground">
                Auto-lock after inactivity
              </span>
              <div
                role="radiogroup"
                aria-label="Inactivity lock timeout"
                className="flex flex-wrap gap-2"
              >
                {INACTIVITY_TIMEOUT_OPTIONS.map((option) => {
                  const selected =
                    summary.inactivityTimeoutMinutes === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => void handleTimeoutChange(option.value)}
                      className={cn(
                        "inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                        selected
                          ? "border-primary/40 bg-accent text-accent-foreground"
                          : "border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-foreground"
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Lock on browser reload toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">
                  Require unlock on browser reload
                </span>
                <span className="text-xs text-text-secondary">
                  Ask for your{" "}
                  {summary.mode === "pin" ? "PIN" : "passphrase"} whenever you
                  refresh or reopen this tab.
                </span>
              </div>
              <Button
                type="button"
                variant={summary.lockOnReload ? "secondary" : "outline"}
                size="sm"
                aria-pressed={summary.lockOnReload}
                onClick={() => void handleLockOnReloadToggle()}
              >
                {summary.lockOnReload ? "Enabled" : "Disabled"}
              </Button>
            </div>

            <Separator />

            {/* Change / Disable triggers */}
            {panel === "none" && (
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => openPanel("change")}
                >
                  Change PIN / passphrase
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => openPanel("disable")}
                >
                  Disable local lock
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Enable or Change credential form */}
        {(panel === "enable" || panel === "change") && (
          <>
            <Separator />
            <form
              onSubmit={
                panel === "enable" ? handleEnableSubmit : handleChangeSubmit
              }
              className="flex flex-col gap-4"
            >
              <h3 className="text-sm font-semibold text-foreground">
                {panel === "enable"
                  ? "Create your local device lock"
                  : "Change local lock credential"}
              </h3>

              {panel === "change" &&
                (summary.mode === "pin" ? (
                  <PinInput
                    id="current-pin"
                    label="Current 6-digit PIN"
                    value={currentCredential}
                    onChange={setCurrentCredential}
                    disabled={isSubmitting}
                  />
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="current-passphrase"
                      className="text-sm font-medium text-foreground"
                    >
                      Current passphrase
                    </label>
                    <Input
                      id="current-passphrase"
                      type="password"
                      autoComplete="off"
                      value={currentCredential}
                      disabled={isSubmitting}
                      onChange={(event) =>
                        setCurrentCredential(event.target.value)
                      }
                      placeholder="Enter your current passphrase"
                    />
                  </div>
                ))}

              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-foreground">
                  Credential type
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={mode === "pin"}
                    onClick={() => {
                      setMode("pin");
                      setCredential("");
                      setConfirmCredential("");
                      setError(null);
                    }}
                    className={cn(
                      "inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                      mode === "pin"
                        ? "border-primary/40 bg-accent text-accent-foreground"
                        : "border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-foreground"
                    )}
                  >
                    6-digit PIN
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === "passphrase"}
                    onClick={() => {
                      setMode("passphrase");
                      setCredential("");
                      setConfirmCredential("");
                      setError(null);
                    }}
                    className={cn(
                      "inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                      mode === "passphrase"
                        ? "border-primary/40 bg-accent text-accent-foreground"
                        : "border-border bg-surface text-text-secondary hover:bg-surface-hover hover:text-foreground"
                    )}
                  >
                    Passphrase
                  </button>
                </div>
              </div>

              {mode === "pin" ? (
                <div className="flex flex-col gap-4">
                  <PinInput
                    id="new-pin"
                    label={panel === "enable" ? "New 6-digit PIN" : "New 6-digit PIN"}
                    value={credential}
                    onChange={setCredential}
                    disabled={isSubmitting}
                  />
                  <PinInput
                    id="confirm-pin"
                    label="Confirm 6-digit PIN"
                    value={confirmCredential}
                    onChange={setConfirmCredential}
                    disabled={isSubmitting}
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="new-passphrase"
                      className="text-sm font-medium text-foreground"
                    >
                      New passphrase (at least 8 characters)
                    </label>
                    <Input
                      id="new-passphrase"
                      type="password"
                      autoComplete="off"
                      value={credential}
                      disabled={isSubmitting}
                      onChange={(event) => setCredential(event.target.value)}
                      placeholder="Enter a memorable passphrase"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="confirm-passphrase"
                      className="text-sm font-medium text-foreground"
                    >
                      Confirm passphrase
                    </label>
                    <Input
                      id="confirm-passphrase"
                      type="password"
                      autoComplete="off"
                      value={confirmCredential}
                      disabled={isSubmitting}
                      onChange={(event) =>
                        setConfirmCredential(event.target.value)
                      }
                      placeholder="Re-enter your passphrase"
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting
                    ? "Saving…"
                    : panel === "enable"
                      ? "Save and enable lock"
                      : "Update credential"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={isSubmitting}
                  onClick={() => {
                    resetForm();
                    setPanel("none");
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </>
        )}

        {/* Disable lock confirmation form */}
        {panel === "disable" && (
          <>
            <Separator />
            <form
              onSubmit={handleDisableSubmit}
              className="flex flex-col gap-4"
            >
              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-semibold text-foreground">
                  Verify current credential to disable lock
                </h3>
                <p className="text-xs text-text-secondary">
                  Disabling the lock removes the device PIN/passphrase verifier
                  without deleting any journal entries.
                </p>
              </div>

              {summary.mode === "pin" ? (
                <PinInput
                  id="disable-pin"
                  label="Current 6-digit PIN"
                  value={currentCredential}
                  onChange={setCurrentCredential}
                  disabled={isSubmitting}
                />
              ) : (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="disable-passphrase"
                    className="text-sm font-medium text-foreground"
                  >
                    Current passphrase
                  </label>
                  <Input
                    id="disable-passphrase"
                    type="password"
                    autoComplete="off"
                    value={currentCredential}
                    disabled={isSubmitting}
                    onChange={(event) =>
                      setCurrentCredential(event.target.value)
                    }
                    placeholder="Enter your current passphrase"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Verifying…" : "Confirm disable lock"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={isSubmitting}
                  onClick={() => {
                    resetForm();
                    setPanel("none");
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </>
        )}

        <Separator />

        {/* Honest security scope disclosure */}
        <div className="flex items-start gap-2.5 text-xs leading-relaxed text-text-muted">
          <ShieldAlert
            className="mt-0.5 size-3.5 shrink-0"
            aria-hidden="true"
          />
          <p>
            <strong className="font-medium text-text-secondary">
              Security scope:
            </strong>{" "}
            The local lock is an application-level access-control overlay on
            this browser, not end-to-end encryption. Someone with direct access
            to browser developer tools or IndexedDB files can still inspect
            unencrypted local records.
          </p>
        </div>
      </div>
    </section>
  );
}
