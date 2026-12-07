"use client";

/**
 * Small client-side PWA manager for Memora.
 *
 * - Captures the Chromium `beforeinstallprompt` event (kept in memory only, never persisted).
 * - Exposes install availability, standalone detection, and an iOS Safari fallback hint.
 * - Tracks service worker update availability and applies updates only on explicit user action.
 *
 * Consumed through `usePwaState()` (useSyncExternalStore), so there is no extra provider.
 */

import * as React from "react";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform?: string }>;
  prompt: () => Promise<void>;
}

export type InstallPlatform =
  /** Already running as an installed app, or installed during this session */
  | "installed"
  /** Chromium native prompt is available via beforeinstallprompt */
  | "native"
  /** iOS / iPadOS Safari: Share → Add to Home Screen */
  | "ios"
  /** No programmatic prompt; installation may be available from the browser menu */
  | "manual";

export type InstallOutcome = "accepted" | "dismissed" | "unavailable";

export interface PwaState {
  hydrated: boolean;
  isStandalone: boolean;
  installedThisSession: boolean;
  canPromptInstall: boolean;
  isIOS: boolean;
  isPrompting: boolean;
  lastOutcome: InstallOutcome | null;
  updateAvailable: boolean;
  isApplyingUpdate: boolean;
}

const SERVER_STATE: PwaState = {
  hydrated: false,
  isStandalone: false,
  installedThisSession: false,
  canPromptInstall: false,
  isIOS: false,
  isPrompting: false,
  lastOutcome: null,
  updateAvailable: false,
  isApplyingUpdate: false,
};

let state: PwaState = SERVER_STATE;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let waitingWorker: ServiceWorker | null = null;
let initialized = false;
const listeners = new Set<() => void>();

function setState(patch: Partial<PwaState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: window-controls-overlay)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches ||
    nav.standalone === true
  );
}

/**
 * Feature-based iOS / iPadOS detection: WebKit on iOS exposes the non-standard
 * `navigator.standalone` property and is touch-first. iPadOS reports a desktop
 * "MacIntel" platform, so we rely on touch points instead of the user agent.
 */
function detectIOS(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator;
  return "standalone" in nav && nav.maxTouchPoints > 1;
}

function initPwa() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  state = {
    ...state,
    hydrated: true,
    isStandalone: detectStandalone(),
    isIOS: detectIOS(),
  };

  window.addEventListener("beforeinstallprompt", (event) => {
    // Suppress the automatic mini-infobar; Memora only prompts after an explicit click.
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    setState({ canPromptInstall: true });
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    setState({
      canPromptInstall: false,
      installedThisSession: true,
      isPrompting: false,
      lastOutcome: "accepted",
    });
  });

  for (const query of [
    "(display-mode: standalone)",
    "(display-mode: window-controls-overlay)",
  ]) {
    window.matchMedia?.(query).addEventListener?.("change", () => {
      setState({ isStandalone: detectStandalone() });
    });
  }
}

// Attach listeners as early as possible on the client (before hydration effects run),
// because `beforeinstallprompt` may fire shortly after the page loads.
if (typeof window !== "undefined") {
  initPwa();
}

function subscribe(listener: () => void) {
  initPwa();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): PwaState {
  return state;
}

function getServerSnapshot(): PwaState {
  return SERVER_STATE;
}

export function usePwaState(): PwaState {
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function getInstallPlatform(s: PwaState): InstallPlatform {
  if (s.isStandalone || s.installedThisSession) return "installed";
  if (s.canPromptInstall) return "native";
  if (s.isIOS) return "ios";
  return "manual";
}

/**
 * Shows the native browser install prompt. Must be called from a user gesture.
 * Returns "unavailable" when the browser has not offered a deferred prompt.
 */
export async function promptInstall(): Promise<InstallOutcome> {
  const promptEvent = deferredPrompt;
  if (!promptEvent || state.isPrompting) {
    return "unavailable";
  }

  setState({ isPrompting: true });
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    // A deferred prompt can only be used once.
    deferredPrompt = null;
    const outcome: InstallOutcome =
      choice.outcome === "accepted" ? "accepted" : "dismissed";
    setState({
      isPrompting: false,
      canPromptInstall: false,
      lastOutcome: outcome,
      installedThisSession:
        outcome === "accepted" ? true : state.installedThisSession,
    });
    return outcome;
  } catch {
    deferredPrompt = null;
    setState({
      isPrompting: false,
      canPromptInstall: false,
      lastOutcome: "unavailable",
    });
    return "unavailable";
  }
}

/* ------------------------------------------------------------------ */
/* Service worker update handling                                      */
/* ------------------------------------------------------------------ */

export const BEFORE_SW_UPDATE_EVENT = "memora:before-sw-update";

export interface BeforeSwUpdateDetail {
  /** Register a pending local write that must complete before the update is applied. */
  waitUntil: (promise: Promise<unknown>) => void;
}

export function markServiceWorkerUpdateAvailable(worker: ServiceWorker) {
  waitingWorker = worker;
  setState({ updateAvailable: true });
}

/**
 * Applies a waiting service worker update after giving open editors a chance to
 * flush pending autosaves to IndexedDB. The page reloads once the new worker takes
 * control (handled by the registrar's `controllerchange` listener).
 */
export async function applyServiceWorkerUpdate(): Promise<void> {
  if (!waitingWorker || state.isApplyingUpdate) return;
  setState({ isApplyingUpdate: true });

  const pending: Promise<unknown>[] = [];
  const detail: BeforeSwUpdateDetail = {
    waitUntil: (promise) => pending.push(promise),
  };
  window.dispatchEvent(
    new CustomEvent<BeforeSwUpdateDetail>(BEFORE_SW_UPDATE_EVENT, { detail })
  );

  // Wait for local Dexie writes (bounded so a stuck write can't block forever).
  await Promise.race([
    Promise.allSettled(pending),
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]);

  waitingWorker.postMessage({ type: "SKIP_WAITING" });
}

/** Test/diagnostic helper: current deferred prompt presence (never persisted). */
export function hasDeferredInstallPrompt(): boolean {
  return deferredPrompt !== null;
}
