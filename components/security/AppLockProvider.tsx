"use client";

import * as React from "react";
import { Lock } from "lucide-react";
import { isIndexedDBAvailable } from "@/lib/db/database";
import {
  DEFAULT_INACTIVITY_TIMEOUT_MINUTES,
  getLocalLockSummary,
  type LocalLockSummary,
} from "@/lib/security/local-lock";
import { startInactivityMonitor } from "@/lib/security/inactivity";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useOptionalUserSession } from "@/components/auth/UserSessionProvider";
import { LockScreen } from "./LockScreen";

interface AppLockContextValue {
  summary: LocalLockSummary;
  isLocked: boolean;
  isLoading: boolean;
  lockNow: () => void;
  refreshLockConfig: (options?: { keepUnlocked?: boolean }) => Promise<void>;
}

const DEFAULT_SUMMARY: LocalLockSummary = {
  enabled: false,
  mode: "pin",
  inactivityTimeoutMinutes: DEFAULT_INACTIVITY_TIMEOUT_MINUTES,
  lockOnReload: true,
  failedAttempts: 0,
  lockedUntil: null,
};

const AppLockContext = React.createContext<AppLockContextValue | null>(null);

export function AppLockProvider({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const userSession = useOptionalUserSession();
  const storageScope = userSession?.storageScope ?? "local";
  const isStorageReady = userSession?.isStorageReady ?? true;
  const [summary, setSummary] =
    React.useState<LocalLockSummary>(DEFAULT_SUMMARY);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isLocked, setIsLocked] = React.useState(false);

  const loadConfig = React.useCallback(
    async (options?: { initialLoad?: boolean; keepUnlocked?: boolean }) => {
      if (!isIndexedDBAvailable()) {
        setIsLoading(false);
        setIsLocked(false);
        return;
      }

      try {
        const nextSummary = await getLocalLockSummary();
        setSummary(nextSummary);

        if (!nextSummary.enabled) {
          setIsLocked(false);
        } else if (options?.initialLoad && nextSummary.lockOnReload) {
          setIsLocked(true);
        } else if (options?.keepUnlocked) {
          setIsLocked(false);
        }
      } catch {
        setSummary(DEFAULT_SUMMARY);
        setIsLocked(false);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  React.useEffect(() => {
    let active = true;

    const initialize = async () => {
      if (!isStorageReady) {
        return;
      }
      if (!isIndexedDBAvailable()) {
        if (active) {
          setIsLoading(false);
          setIsLocked(false);
        }
        return;
      }

      try {
        const nextSummary = await getLocalLockSummary();
        if (!active) return;
        setSummary(nextSummary);
        setIsLocked(nextSummary.enabled && nextSummary.lockOnReload);
      } catch {
        if (!active) return;
        setSummary(DEFAULT_SUMMARY);
        setIsLocked(false);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void initialize();

    return () => {
      active = false;
    };
  }, [storageScope, isStorageReady]);

  const lockNow = React.useCallback(() => {
    if (summary.enabled) {
      setIsLocked(true);
    }
  }, [summary.enabled]);

  // Auto-lock on inactivity and after returning to a hidden tab beyond timeout
  React.useEffect(() => {
    if (
      isLoading ||
      isLocked ||
      !summary.enabled ||
      summary.inactivityTimeoutMinutes <= 0
    ) {
      return;
    }

    const timeoutMs = summary.inactivityTimeoutMinutes * 60 * 1_000;
    return startInactivityMonitor({
      timeoutMs,
      onIdle: () => {
        setIsLocked(true);
      },
    });
  }, [
    isLoading,
    isLocked,
    summary.enabled,
    summary.inactivityTimeoutMinutes,
  ]);

  const refreshLockConfig = React.useCallback(
    async (options?: { keepUnlocked?: boolean }) => {
      await loadConfig({ keepUnlocked: options?.keepUnlocked ?? true });
    },
    [loadConfig]
  );

  const value = React.useMemo<AppLockContextValue>(
    () => ({
      summary,
      isLocked,
      isLoading,
      lockNow,
      refreshLockConfig,
    }),
    [summary, isLocked, isLoading, lockNow, refreshLockConfig]
  );

  // During SSR and initial hydration (`!hydrated`), always render `{children}`
  // so Next.js can prerender and validate all child route segments for instant
  // navigation. No private journal data exists during SSR (IndexedDB is client-only
  // and `useEntries`/`useEntry` stay gated until unlocked).
  // Once hydrated on the client, withhold workspace children while checking the
  // local lock state or while locked so private content is never mounted under
  // the lock screen.
  if (hydrated && isLoading) {
    return (
      <AppLockContext.Provider value={value}>
        <div
          aria-busy="true"
          className="flex min-h-screen w-full items-center justify-center bg-background px-4"
        >
          <div className="flex items-center gap-2.5 text-sm text-text-secondary">
            <Lock className="size-4 text-primary" aria-hidden="true" />
            <span>Opening private notebook…</span>
          </div>
        </div>
      </AppLockContext.Provider>
    );
  }

  if (hydrated && isLocked && summary.enabled) {
    return (
      <AppLockContext.Provider value={value}>
        <LockScreen
          mode={summary.mode}
          initialLockedUntil={summary.lockedUntil}
          onUnlocked={() => {
            setIsLocked(false);
            void refreshLockConfig({ keepUnlocked: true });
          }}
        />
      </AppLockContext.Provider>
    );
  }

  return (
    <AppLockContext.Provider value={value}>
      {children}
    </AppLockContext.Provider>
  );
}

export function useOptionalAppLock(): AppLockContextValue | null {
  return React.useContext(AppLockContext);
}

export function useAppLock(): AppLockContextValue {
  const ctx = React.useContext(AppLockContext);
  if (!ctx) {
    throw new Error("useAppLock must be used within AppLockProvider");
  }
  return ctx;
}
