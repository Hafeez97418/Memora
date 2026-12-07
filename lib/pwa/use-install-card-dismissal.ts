"use client";

import * as React from "react";

export const INSTALL_CARD_DISMISSED_KEY = "memora_install_card_dismissed_until";
export const INSTALL_CARD_DISMISS_DAYS = 30;

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readIsDismissedSnapshot(): boolean {
  try {
    const raw = window.localStorage.getItem(INSTALL_CARD_DISMISSED_KEY);
    const value = raw ? Number(raw) : 0;
    return Number.isFinite(value) && value > Date.now();
  } catch {
    return false;
  }
}

/**
 * Whether the install onboarding card is currently snoozed. Returns `true` on the server
 * so the card never flashes during hydration.
 */
export function useInstallCardDismissed(): {
  dismissed: boolean;
  dismiss: () => void;
} {
  const dismissed = React.useSyncExternalStore(
    subscribe,
    readIsDismissedSnapshot,
    () => true
  );

  const dismiss = React.useCallback(() => {
    const until = Date.now() + INSTALL_CARD_DISMISS_DAYS * 24 * 60 * 60 * 1000;
    try {
      window.localStorage.setItem(INSTALL_CARD_DISMISSED_KEY, String(until));
    } catch {
      // Ignore storage restrictions; card simply reappears next session.
    }
    for (const listener of listeners) listener();
  }, []);

  return { dismissed, dismiss };
}
