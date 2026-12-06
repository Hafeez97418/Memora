export interface RetryPolicyConfig {
  baseDelayMs: number;
  maxDelayMs: number;
  maxAttempts: number;
  jitterFactor: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicyConfig = {
  baseDelayMs: 2_000,
  maxDelayMs: 300_000, // 5 minutes ceiling
  maxAttempts: 8,
  jitterFactor: 0.25,
};

/**
 * Classifies HTTP response status codes for sync retry eligibility.
 * Permanent 4xx errors (400, 401, 403, 404, 422) must not loop indefinitely.
 */
export function isRetryableHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/**
 * Parses an HTTP `Retry-After` header (delta seconds or HTTP-date) into milliseconds.
 */
export function parseRetryAfterMs(
  headerValue: string | null | undefined,
  nowMs = Date.now()
): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  // Delta-seconds format (e.g., "120")
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(seconds) || seconds < 0) return null;
    return Math.min(seconds * 1_000, 900_000);
  }

  // HTTP-date format (e.g., "Wed, 21 Oct 2026 07:28:00 GMT")
  const parsedDateMs = Date.parse(trimmed);
  if (Number.isNaN(parsedDateMs)) return null;
  return Math.min(Math.max(0, parsedDateMs - nowMs), 900_000);
}

/**
 * Computes exponential backoff with bounded jitter, respecting server Retry-After hints.
 */
export function computeBackoffDelayMs(
  attemptCount: number,
  options?: {
    retryAfterMs?: number | null;
    randomValue?: number;
    config?: Partial<RetryPolicyConfig>;
  }
): number {
  const cfg: RetryPolicyConfig = {
    ...DEFAULT_RETRY_POLICY,
    ...options?.config,
  };

  const exponent = Math.max(0, attemptCount - 1);
  const rawDelay = Math.min(
    cfg.maxDelayMs,
    cfg.baseDelayMs * Math.pow(2, exponent)
  );

  // Bounded jitter in [1 - jitterFactor, 1 + jitterFactor]
  const rand =
    typeof options?.randomValue === "number"
      ? Math.min(1, Math.max(0, options.randomValue))
      : Math.random();
  const multiplier = 1 + (rand * 2 - 1) * cfg.jitterFactor;
  const jittered = Math.round(
    Math.min(cfg.maxDelayMs, Math.max(cfg.baseDelayMs, rawDelay * multiplier))
  );

  if (
    typeof options?.retryAfterMs === "number" &&
    Number.isFinite(options.retryAfterMs) &&
    options.retryAfterMs > 0
  ) {
    return Math.max(jittered, Math.round(options.retryAfterMs));
  }

  return jittered;
}

export function computeNextRetryIso(
  attemptCount: number,
  options?: {
    retryAfterMs?: number | null;
    nowMs?: number;
    randomValue?: number;
    config?: Partial<RetryPolicyConfig>;
  }
): string {
  const nowMs = options?.nowMs ?? Date.now();
  const delayMs = computeBackoffDelayMs(attemptCount, options);
  return new Date(nowMs + delayMs).toISOString();
}

export function hasExceededMaxAttempts(
  attemptCount: number,
  maxAttempts = DEFAULT_RETRY_POLICY.maxAttempts
): boolean {
  return attemptCount >= maxAttempts;
}
