/**
 * Browser inactivity & tab-visibility lock tracker.
 *
 * Tracks user interactions with light throttling and triggers `onIdle`
 * after `timeoutMs` of inactivity or when returning to a tab hidden longer
 * than `timeoutMs`. Cleans up all listeners and timers safely.
 */

const ACTIVITY_EVENTS: Array<keyof WindowEventMap> = [
  "pointerdown",
  "keydown",
  "touchstart",
  "scroll",
];

const ACTIVITY_THROTTLE_MS = 1_000;

export interface InactivityMonitorOptions {
  timeoutMs: number;
  onIdle: () => void;
}

export function startInactivityMonitor({
  timeoutMs,
  onIdle,
}: InactivityMonitorOptions): () => void {
  if (typeof window === "undefined" || timeoutMs <= 0) {
    return () => {};
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastActivityAt = Date.now();
  let hiddenAt: number | null = null;
  let active = true;

  const triggerIdle = () => {
    if (!active) return;
    clearTimer();
    onIdle();
  };

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const resetTimer = () => {
    if (!active) return;
    clearTimer();
    timer = setTimeout(triggerIdle, timeoutMs);
  };

  const handleActivity = () => {
    if (!active || document.visibilityState === "hidden") return;
    const now = Date.now();
    if (now - lastActivityAt < ACTIVITY_THROTTLE_MS) return;
    lastActivityAt = now;
    resetTimer();
  };

  const handleVisibilityChange = () => {
    if (!active) return;
    if (document.visibilityState === "hidden") {
      hiddenAt = Date.now();
      clearTimer();
      return;
    }

    // Tab became visible again — lock if elapsed hidden time exceeded timeout
    const now = Date.now();
    const reference = hiddenAt ?? lastActivityAt;
    hiddenAt = null;
    if (now - reference >= timeoutMs) {
      triggerIdle();
    } else {
      const remaining = Math.max(timeoutMs - (now - reference), 100);
      clearTimer();
      timer = setTimeout(triggerIdle, remaining);
    }
  };

  for (const eventName of ACTIVITY_EVENTS) {
    window.addEventListener(eventName, handleActivity, { passive: true });
  }
  document.addEventListener("visibilitychange", handleVisibilityChange);

  resetTimer();

  return () => {
    active = false;
    clearTimer();
    for (const eventName of ACTIVITY_EVENTS) {
      window.removeEventListener(eventName, handleActivity);
    }
    document.removeEventListener("visibilitychange", handleVisibilityChange);
  };
}
