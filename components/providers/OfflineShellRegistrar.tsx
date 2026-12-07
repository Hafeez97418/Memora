"use client";

import * as React from "react";
import { markServiceWorkerUpdateAvailable } from "@/lib/pwa/pwa-store";

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Registers Memora's single service worker (`/sw.js`) in production and watches for
 * updates. New workers wait in the "installed" state until the user applies the update
 * from the update banner, so an active editing session is never swapped silently.
 */
export function OfflineShellRegistrar() {
  React.useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      process.env.NODE_ENV !== "production"
    ) {
      return;
    }

    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    let reloading = false;
    const hadControllerAtStart = Boolean(navigator.serviceWorker.controller);

    const trackInstalling = (worker: ServiceWorker | null) => {
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        // An "installed" worker while a controller exists is an update waiting for approval.
        if (
          worker.state === "installed" &&
          navigator.serviceWorker.controller
        ) {
          markServiceWorkerUpdateAvailable(worker);
        }
      });
    };

    const handleControllerChange = () => {
      // Reload only when an update replaced an existing controller (user approved it).
      if (!hadControllerAtStart || reloading) return;
      reloading = true;
      window.location.reload();
    };

    const handleVisibility = (registration: ServiceWorkerRegistration) => () => {
      if (document.visibilityState === "visible") {
        registration.update().catch(() => {});
      }
    };

    let visibilityListener: (() => void) | null = null;

    const register = async () => {
      try {
        const buildId = process.env.NEXT_PUBLIC_MEMORA_BUILD_ID || "dev";
        const registration = await navigator.serviceWorker.register(
          `/sw.js?v=${encodeURIComponent(buildId)}`,
          { scope: "/", updateViaCache: "none" }
        );
        if (cancelled) return;

        if (registration.waiting && navigator.serviceWorker.controller) {
          markServiceWorkerUpdateAvailable(registration.waiting);
        }
        trackInstalling(registration.installing);
        registration.addEventListener("updatefound", () => {
          trackInstalling(registration.installing);
        });

        navigator.serviceWorker.addEventListener(
          "controllerchange",
          handleControllerChange
        );

        visibilityListener = handleVisibility(registration);
        document.addEventListener("visibilitychange", visibilityListener);
        intervalId = setInterval(() => {
          registration.update().catch(() => {});
        }, UPDATE_CHECK_INTERVAL_MS);
      } catch {
        // Non-fatal: IndexedDB persistence still works even if SW registration fails
      }
    };

    const start = () => void register();

    if (document.readyState === "complete") {
      start();
    } else {
      window.addEventListener("load", start, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener("load", start);
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        handleControllerChange
      );
      if (visibilityListener) {
        document.removeEventListener("visibilitychange", visibilityListener);
      }
      if (intervalId) clearInterval(intervalId);
    };
  }, []);

  return null;
}
