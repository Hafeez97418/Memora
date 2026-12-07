"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  SessionProvider,
  signOut as nextAuthSignOut,
  useSession,
} from "next-auth/react";
import {
  clearCachedDeviceProfile,
  getCachedDeviceProfile,
  readCachedDeviceProfileSync,
  saveCachedDeviceProfile,
  type CachedDeviceProfile,
} from "@/lib/security/local-lock";
import {
  DEFAULT_LOCAL_STORAGE_SCOPE,
  deriveAccountStorageScope,
  getActiveStorageScope,
  isIndexedDBAvailable,
  setActiveStorageScope,
  subscribeToStorageScope,
} from "@/lib/db/database";
import { useOnlineStatus } from "@/lib/hooks/use-online-status";

export interface SessionUser {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
}

export type EffectiveSessionStatus =
  | "loading"
  | "authenticated"
  | "offline_cached"
  | "unauthenticated";

interface UserSessionContextValue {
  user: SessionUser | null;
  status: EffectiveSessionStatus;
  /** True only when backed by an active online Auth.js session */
  isOnlineAuthenticated: boolean;
  /** True when user is online-authenticated or previously authenticated on this device */
  hasDeviceAccount: boolean;
  /** Active per-account IndexedDB scope key (e.g. "u_<hash>" or "local") */
  storageScope: string;
  /** True once the active account scope has been resolved and activated in Dexie */
  isStorageReady: boolean;
  isSigningOut: boolean;
  signOut: () => Promise<void>;
}

const UserSessionContext = React.createContext<UserSessionContextValue | null>(
  null
);

function getServerScope(): string {
  return DEFAULT_LOCAL_STORAGE_SCOPE;
}

function UserSessionBridge({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const { data: session, status: nextAuthStatus } = useSession();
  const activeDbScope = React.useSyncExternalStore(
    subscribeToStorageScope,
    getActiveStorageScope,
    getServerScope
  );

  const [cachedProfile, setCachedProfile] =
    React.useState<CachedDeviceProfile | null>(null);
  const [cacheLoaded, setCacheLoaded] = React.useState(false);
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  // Load previously verified non-secret profile for offline display & scope restoration
  React.useEffect(() => {
    let active = true;

    const loadCachedProfile = async () => {
      const syncProfile = readCachedDeviceProfileSync();
      if (syncProfile && active) {
        setCachedProfile(syncProfile);
        setCacheLoaded(true);
        return;
      }

      if (!isIndexedDBAvailable()) {
        if (active) setCacheLoaded(true);
        return;
      }

      try {
        const profile = await getCachedDeviceProfile();
        if (active) {
          setCachedProfile(profile);
          setCacheLoaded(true);
        }
      } catch {
        if (active) setCacheLoaded(true);
      }
    };

    void loadCachedProfile();

    return () => {
      active = false;
    };
  }, []);

  // Derive target status, user, and isolated IndexedDB storage scope
  const resolved = React.useMemo(() => {
    if (nextAuthStatus === "authenticated" && session?.user) {
      const sessionUser: SessionUser = {
        id: session.user.id ?? "",
        name: session.user.name ?? null,
        email: session.user.email ?? null,
        image: session.user.image ?? null,
      };
      return {
        user: sessionUser,
        status: "authenticated" as EffectiveSessionStatus,
        isOnlineAuthenticated: true,
        hasDeviceAccount: true,
        targetScope: deriveAccountStorageScope(sessionUser),
        targetReady: true,
      };
    }

    if (!isOnline && cachedProfile) {
      const offlineUser: SessionUser = {
        id: cachedProfile.id,
        name: cachedProfile.name,
        email: cachedProfile.email,
        image: cachedProfile.image,
      };
      return {
        user: offlineUser,
        status: "offline_cached" as EffectiveSessionStatus,
        isOnlineAuthenticated: false,
        hasDeviceAccount: true,
        targetScope: deriveAccountStorageScope(offlineUser),
        targetReady: true,
      };
    }

    // While online and Auth.js session is still loading, hold DB readiness so we
    // never briefly open a previous user's or guest IndexedDB database.
    if (nextAuthStatus === "loading") {
      return {
        user: null,
        status: "loading" as EffectiveSessionStatus,
        isOnlineAuthenticated: false,
        hasDeviceAccount: Boolean(cachedProfile),
        targetScope: DEFAULT_LOCAL_STORAGE_SCOPE,
        targetReady: false,
      };
    }

    if (!isOnline && !cacheLoaded) {
      return {
        user: null,
        status: "loading" as EffectiveSessionStatus,
        isOnlineAuthenticated: false,
        hasDeviceAccount: false,
        targetScope: DEFAULT_LOCAL_STORAGE_SCOPE,
        targetReady: false,
      };
    }

    return {
      user: null,
      status: "unauthenticated" as EffectiveSessionStatus,
      isOnlineAuthenticated: false,
      hasDeviceAccount: false,
      targetScope: DEFAULT_LOCAL_STORAGE_SCOPE,
      targetReady: true,
    };
  }, [nextAuthStatus, session, cachedProfile, cacheLoaded, isOnline]);

  // Activate the resolved account's isolated Dexie database before children query it
  React.useLayoutEffect(() => {
    if (!resolved.targetReady) return;
    setActiveStorageScope(resolved.targetScope);
  }, [resolved.targetReady, resolved.targetScope]);

  const isStorageReady =
    resolved.targetReady && activeDbScope === resolved.targetScope;

  // Persist non-secret profile pointer whenever a real Auth.js session is verified online
  React.useEffect(() => {
    if (
      !isStorageReady ||
      nextAuthStatus !== "authenticated" ||
      !session?.user?.id ||
      !isIndexedDBAvailable()
    ) {
      return;
    }

    const profile: CachedDeviceProfile = {
      id: session.user.id,
      name: session.user.name ?? null,
      email: session.user.email ?? null,
      image: session.user.image ?? null,
      lastVerifiedAt: new Date().toISOString(),
    };

    void saveCachedDeviceProfile(profile)
      .then(() => setCachedProfile(profile))
      .catch(() => {});
  }, [
    isStorageReady,
    nextAuthStatus,
    session?.user?.id,
    session?.user?.name,
    session?.user?.email,
    session?.user?.image,
  ]);

  const handleSignOut = React.useCallback(async () => {
    setIsSigningOut(true);
    try {
      // Never delete the signing-out user's private scoped IndexedDB database;
      // clear only the active device profile pointer and switch away from their scope
      // so the next user on this device starts completely isolated.
      if (isIndexedDBAvailable()) {
        await clearCachedDeviceProfile().catch(() => {});
      }
      setCachedProfile(null);
      setActiveStorageScope(DEFAULT_LOCAL_STORAGE_SCOPE);
      await nextAuthSignOut({ callbackUrl: "/login" });
    } catch {
      setIsSigningOut(false);
      router.push("/login");
    }
  }, [router]);

  const value = React.useMemo<UserSessionContextValue>(
    () => ({
      user: resolved.user,
      status: resolved.status,
      isOnlineAuthenticated: resolved.isOnlineAuthenticated,
      hasDeviceAccount: resolved.hasDeviceAccount,
      storageScope: resolved.targetScope,
      isStorageReady,
      isSigningOut,
      signOut: handleSignOut,
    }),
    [resolved, isStorageReady, isSigningOut, handleSignOut]
  );

  return (
    <UserSessionContext.Provider value={value}>
      {children}
    </UserSessionContext.Provider>
  );
}

export function UserSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionProvider refetchOnWindowFocus={false} refetchWhenOffline={false}>
      <UserSessionBridge>{children}</UserSessionBridge>
    </SessionProvider>
  );
}

export function useUserSession(): UserSessionContextValue {
  const ctx = React.useContext(UserSessionContext);
  if (!ctx) {
    throw new Error("useUserSession must be used within UserSessionProvider");
  }
  return ctx;
}

export function useOptionalUserSession(): UserSessionContextValue | null {
  return React.useContext(UserSessionContext);
}
