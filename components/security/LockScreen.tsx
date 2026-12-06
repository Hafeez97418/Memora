"use client";

import * as React from "react";
import { AlertCircle, HardDrive, Loader2, Lock } from "lucide-react";
import type { LockCredentialMode } from "@/lib/db/database";
import {
  getRemainingThrottleSeconds,
  verifyLocalLockCredential,
} from "@/lib/security/local-lock";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PinInput } from "./PinInput";

interface LockScreenProps {
  mode: LockCredentialMode;
  initialLockedUntil: string | null;
  onUnlocked: () => void;
}

export function LockScreen({
  mode,
  initialLockedUntil,
  onUnlocked,
}: LockScreenProps) {
  const [credential, setCredential] = React.useState("");
  const [isVerifying, setIsVerifying] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [throttleSeconds, setThrottleSeconds] = React.useState<number>(() =>
    getRemainingThrottleSeconds(initialLockedUntil)
  );

  React.useEffect(() => {
    if (throttleSeconds <= 0) return;
    const timer = setInterval(() => {
      setThrottleSeconds((prev) => {
        if (prev <= 1) {
          setError(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1_000);
    return () => clearInterval(timer);
  }, [throttleSeconds]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isVerifying || throttleSeconds > 0) return;

    const trimmed = mode === "pin" ? credential.replace(/\D/g, "") : credential;
    if (mode === "pin" && trimmed.length !== 6) {
      setError("Enter all 6 digits of your PIN.");
      return;
    }
    if (mode === "passphrase" && trimmed.length === 0) {
      setError("Enter your local passphrase to unlock.");
      return;
    }

    setIsVerifying(true);
    setError(null);

    try {
      const result = await verifyLocalLockCredential(trimmed);
      if (result.verified) {
        setCredential("");
        onUnlocked();
        return;
      }

      setCredential("");
      if (result.throttledSecondsRemaining > 0) {
        setThrottleSeconds(result.throttledSecondsRemaining);
      }
      setError(result.error ?? "Incorrect credential. Please try again.");
    } catch {
      setError("Could not verify your credential on this device.");
    } finally {
      setIsVerifying(false);
    }
  };

  const isDisabled = isVerifying || throttleSeconds > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-screen-title"
      className="flex min-h-screen w-full flex-col items-center justify-center bg-background px-4 py-10"
    >
      <div className="flex w-full max-w-[420px] flex-col gap-6">
        {/* Quiet Memora branding (non-navigable while locked) */}
        <div className="flex items-center justify-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-accent text-accent-foreground"
          >
            <Lock className="size-4" />
          </span>
          <span className="font-serif text-[23px] font-medium tracking-tight text-foreground">
            Memora
          </span>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-5 rounded-[10px] border border-border bg-surface p-6 sm:p-8"
        >
          <header className="flex flex-col gap-1.5 text-center">
            <h1
              id="lock-screen-title"
              className="font-serif text-[26px] leading-tight font-normal tracking-[-0.015em] text-foreground"
            >
              Notebook locked
            </h1>
            <p className="text-sm leading-relaxed text-text-secondary">
              {mode === "pin"
                ? "Enter your 6-digit device PIN to unlock your journal."
                : "Enter your local passphrase to unlock your journal."}
            </p>
          </header>

          {mode === "pin" ? (
            <PinInput
              id="unlock-pin"
              label="6-digit PIN"
              value={credential}
              onChange={(val) => {
                setCredential(val);
                if (error && throttleSeconds === 0) setError(null);
              }}
              disabled={isDisabled}
              invalid={Boolean(error)}
              autoFocus
            />
          ) : (
            <div className="flex flex-col gap-2">
              <label
                htmlFor="unlock-passphrase"
                className="text-sm font-medium text-foreground"
              >
                Passphrase
              </label>
              <Input
                id="unlock-passphrase"
                type="password"
                autoComplete="off"
                autoFocus
                value={credential}
                disabled={isDisabled}
                aria-invalid={Boolean(error) || undefined}
                onChange={(event) => {
                  setCredential(event.target.value);
                  if (error && throttleSeconds === 0) setError(null);
                }}
                placeholder="Enter your local passphrase"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-status-failed-soft px-3.5 py-2.5 text-sm text-status-failed"
            >
              <AlertCircle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <p className="leading-snug">
                {throttleSeconds > 0
                  ? `Too many failed attempts. Wait ${throttleSeconds}s before trying again.`
                  : error}
              </p>
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            disabled={
              isDisabled ||
              (mode === "pin" ? credential.length < 6 : credential.length === 0)
            }
            className="w-full"
          >
            {isVerifying ? (
              <>
                <Loader2
                  data-icon="inline-start"
                  className="motion-safe:animate-spin"
                  aria-hidden="true"
                />
                <span>Verifying…</span>
              </>
            ) : throttleSeconds > 0 ? (
              <span>Locked ({throttleSeconds}s)</span>
            ) : (
              <span>Unlock</span>
            )}
          </Button>

          <div className="flex items-center justify-center gap-1.5 text-xs text-text-muted">
            <HardDrive className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Verified locally on this device — works offline</span>
          </div>
        </form>
      </div>
    </div>
  );
}
