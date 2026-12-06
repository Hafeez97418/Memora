"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { SessionProvider, signOut as nextAuthSignOut, useSession } from "next-auth/react";
import {
  clearCachedDeviceProfile,
  getCachedDeviceProfile,
  saveCachedDeviceProfile,
  type CachedDeviceProfile,
} from "@/lib/security/local-lock";
import { isIndexedDBAvailable } from "@/lib/db/database";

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
  isSigningOut: boolean;
  signOut: () => Promise<void>;
}

const UserSessionContext = React.createContext<UserSessionContextValue | null>(
  null
);

function UserSessionBridge({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data: session, status: nextAuthStatus } = useSession();
  const [cachedProfile, setCachedProfile] =
    React.useState<CachedDeviceProfile | null>(null);
  const [cacheLoaded, setCacheLoaded] = React.useState(false);
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  // Load previously verified non-secret profile from IndexedDB for offline display
  React.useEffect(() => {
    let active = true;

    const loadCachedProfile = async () => {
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

  // Persist non-secret profile snapshot whenever a real Auth.js session is verified online
  React.useEffect(() => {
    if (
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
    nextAuthStatus,
    session?.user?.id,
    session?.user?.name,
    session?.user?.email,
    session?.user?.image,
  ]);

  const handleSignOut = React.useCallback(async () => {
    setIsSigningOut(true);
    try {
      // Never delete journal entries or attachments from IndexedDB on logout;
      // clear only the cached account profile metadata.
      if (isIndexedDBAvailable()) {
        await clearCachedDeviceProfile().catch(() => {});
      }
      setCachedProfile(null);
      await nextAuthSignOut({ callbackUrl: "/login" });
    } catch {
      // If offline during sign out, stay graceful and navigate to /login
      setIsSigningOut(false);
      router.push("/login");
    }
  }, [router]);

  const value = React.useMemo<UserSessionContextValue>(() => {
    if (nextAuthStatus === "authenticated" && session?.user) {
      return {
        user: {
          id: session.user.id ?? "",
          name: session.user.name ?? null,
          email: session.user.email ?? null,
          image: session.user.image ?? null,
        },
        status: "authenticated",
        isOnlineAuthenticated: true,
        hasDeviceAccount: true,
        isSigningOut,
        signOut: handleSignOut,
      };
    }

    const isBrowserOffline =
      typeof navigator !== "undefined" && navigator.onLine === false;

    if (cachedProfile && (isBrowserOffline || nextAuthStatus === "loading")) {
      return {
        user: {
          id: cachedProfile.id,
          name: cachedProfile.name,
          email: cachedProfile.email,
          image: cachedProfile.image,
        },
        status: "offline_cached",
        isOnlineAuthenticated: false,
        hasDeviceAccount: true,
        isSigningOut,
        signOut: handleSignOut,
      };
    }

    if (nextAuthStatus === "loading" && !cacheLoaded) {
      return {
        user: null,
        status: "loading",
        isOnlineAuthenticated: false,
        hasDeviceAccount: false,
        isSigningOut,
        signOut: handleSignOut,
      };
    }

    return {
      user: null,
      status: "unauthenticated",
      isOnlineAuthenticated: false,
      hasDeviceAccount: false,
      isSigningOut,
      signOut: handleSignOut,
    };
  }, [nextAuthStatus, session, cachedProfile, cacheLoaded, isSigningOut, handleSignOut]);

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
