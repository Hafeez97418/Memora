import {
  ensureDatabaseOpen,
  type LocalLockRecord,
  type LockCredentialMode,
} from "@/lib/db/database";
import {
  deriveLockVerifier,
  generateRandomSaltBase64,
  PBKDF2_ITERATIONS,
  verifyDigestMatch,
} from "./crypto";

export const DEVICE_LOCK_ID = "device_lock" as const;
export const DEFAULT_INACTIVITY_TIMEOUT_MINUTES = 5;

export const INACTIVITY_TIMEOUT_OPTIONS = [
  { value: 1, label: "1 minute" },
  { value: 5, label: "5 minutes" },
  { value: 15, label: "15 minutes" },
  { value: 30, label: "30 minutes" },
  { value: 0, label: "Manual lock only" },
] as const;

/**
 * Public UI-safe view of the lock configuration (never exposes salt or verifier).
 */
export interface LocalLockSummary {
  enabled: boolean;
  mode: LockCredentialMode;
  inactivityTimeoutMinutes: number;
  lockOnReload: boolean;
  failedAttempts: number;
  lockedUntil: string | null;
}

export interface LockValidationResult {
  valid: boolean;
  error?: string;
}

export interface VerifyLockResult {
  verified: boolean;
  throttledSecondsRemaining: number;
  failedAttempts: number;
  error?: string;
}

const PIN_PATTERN = /^\d{6}$/;
const MIN_PASSPHRASE_LENGTH = 8;
const MAX_PASSPHRASE_LENGTH = 128;

export function validateCredential(
  mode: LockCredentialMode,
  credential: string
): LockValidationResult {
  if (mode === "pin") {
    if (!PIN_PATTERN.test(credential)) {
      return {
        valid: false,
        error: "PIN must be exactly 6 numeric digits.",
      };
    }
    return { valid: true };
  }

  if (credential.length < MIN_PASSPHRASE_LENGTH) {
    return {
      valid: false,
      error: `Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters long.`,
    };
  }

  if (credential.length > MAX_PASSPHRASE_LENGTH) {
    return {
      valid: false,
      error: `Passphrase must be at most ${MAX_PASSPHRASE_LENGTH} characters long.`,
    };
  }

  return { valid: true };
}

function getThrottleDelaySeconds(failedAttempts: number): number {
  if (failedAttempts <= 3) return 0;
  if (failedAttempts === 4) return 15;
  if (failedAttempts === 5) return 30;
  if (failedAttempts === 6) return 60;
  return 300;
}

export function getRemainingThrottleSeconds(lockedUntil: string | null): number {
  if (!lockedUntil) return 0;
  const remainingMs = new Date(lockedUntil).getTime() - Date.now();
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

function toSummary(record: LocalLockRecord | undefined): LocalLockSummary {
  if (!record) {
    return {
      enabled: false,
      mode: "pin",
      inactivityTimeoutMinutes: DEFAULT_INACTIVITY_TIMEOUT_MINUTES,
      lockOnReload: true,
      failedAttempts: 0,
      lockedUntil: null,
    };
  }

  return {
    enabled: record.enabled,
    mode: record.mode,
    inactivityTimeoutMinutes: record.inactivity_timeout_minutes,
    lockOnReload: record.lock_on_reload,
    failedAttempts: record.failed_attempts,
    lockedUntil: record.locked_until,
  };
}

export async function getLocalLockSummary(): Promise<LocalLockSummary> {
  const db = await ensureDatabaseOpen();
  const record = await db.security.get(DEVICE_LOCK_ID);
  return toSummary(record);
}

/**
 * Enables the local PIN or passphrase lock by deriving a salted PBKDF2 verifier
 * and storing only the salt + verifier in IndexedDB.
 */
export async function enableLocalLock(params: {
  mode: LockCredentialMode;
  credential: string;
  confirmCredential: string;
  inactivityTimeoutMinutes?: number;
  lockOnReload?: boolean;
}): Promise<LocalLockSummary> {
  const validation = validateCredential(params.mode, params.credential);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  if (params.credential !== params.confirmCredential) {
    throw new Error(
      params.mode === "pin"
        ? "PIN confirmation does not match."
        : "Passphrase confirmation does not match."
    );
  }

  const db = await ensureDatabaseOpen();
  const existing = await db.security.get(DEVICE_LOCK_ID);
  const salt = generateRandomSaltBase64();
  const verifier = await deriveLockVerifier(
    params.credential,
    salt,
    PBKDF2_ITERATIONS
  );

  const record: LocalLockRecord = {
    id: DEVICE_LOCK_ID,
    enabled: true,
    mode: params.mode,
    salt,
    verifier,
    iterations: PBKDF2_ITERATIONS,
    inactivity_timeout_minutes:
      params.inactivityTimeoutMinutes ??
      existing?.inactivity_timeout_minutes ??
      DEFAULT_INACTIVITY_TIMEOUT_MINUTES,
    lock_on_reload: params.lockOnReload ?? existing?.lock_on_reload ?? true,
    failed_attempts: 0,
    locked_until: null,
    updated_at: new Date().toISOString(),
  };

  await db.security.put(record);
  return toSummary(record);
}

/**
 * Verifies a candidate PIN/passphrase against the stored salted PBKDF2 verifier
 * with progressive throttling persisted in IndexedDB.
 */
export async function verifyLocalLockCredential(
  candidate: string
): Promise<VerifyLockResult> {
  const db = await ensureDatabaseOpen();
  const record = await db.security.get(DEVICE_LOCK_ID);

  if (!record || !record.enabled) {
    return {
      verified: true,
      throttledSecondsRemaining: 0,
      failedAttempts: 0,
    };
  }

  const activeThrottle = getRemainingThrottleSeconds(record.locked_until);
  if (activeThrottle > 0) {
    return {
      verified: false,
      throttledSecondsRemaining: activeThrottle,
      failedAttempts: record.failed_attempts,
      error: `Too many failed attempts. Try again in ${activeThrottle} seconds.`,
    };
  }

  const derivedCandidate = await deriveLockVerifier(
    candidate,
    record.salt,
    record.iterations
  );
  const matched = verifyDigestMatch(derivedCandidate, record.verifier);

  if (matched) {
    await db.security.update(DEVICE_LOCK_ID, {
      failed_attempts: 0,
      locked_until: null,
      updated_at: new Date().toISOString(),
    });
    return {
      verified: true,
      throttledSecondsRemaining: 0,
      failedAttempts: 0,
    };
  }

  const nextFailures = record.failed_attempts + 1;
  const delaySeconds = getThrottleDelaySeconds(nextFailures);
  const lockedUntil =
    delaySeconds > 0
      ? new Date(Date.now() + delaySeconds * 1000).toISOString()
      : null;

  await db.security.update(DEVICE_LOCK_ID, {
    failed_attempts: nextFailures,
    locked_until: lockedUntil,
    updated_at: new Date().toISOString(),
  });

  const credentialName = record.mode === "pin" ? "PIN" : "passphrase";
  const error =
    delaySeconds > 0
      ? `Incorrect ${credentialName}. Please wait ${delaySeconds} seconds before trying again.`
      : `Incorrect ${credentialName}. Please try again.`;

  return {
    verified: false,
    throttledSecondsRemaining: delaySeconds,
    failedAttempts: nextFailures,
    error,
  };
}

/**
 * Changes the active PIN or passphrase only after verifying the current credential.
 */
export async function changeLocalLockCredential(params: {
  currentCredential: string;
  nextMode: LockCredentialMode;
  nextCredential: string;
  confirmNextCredential: string;
}): Promise<LocalLockSummary> {
  const check = await verifyLocalLockCredential(params.currentCredential);
  if (!check.verified) {
    throw new Error(check.error ?? "Current credential is incorrect.");
  }

  return enableLocalLock({
    mode: params.nextMode,
    credential: params.nextCredential,
    confirmCredential: params.confirmNextCredential,
  });
}

/**
 * Disables the local lock only after verifying the current credential.
 */
export async function disableLocalLock(
  currentCredential: string
): Promise<LocalLockSummary> {
  const check = await verifyLocalLockCredential(currentCredential);
  if (!check.verified) {
    throw new Error(check.error ?? "Current credential is incorrect.");
  }

  const db = await ensureDatabaseOpen();
  await db.security.delete(DEVICE_LOCK_ID);
  return toSummary(undefined);
}

/**
 * Updates non-credential lock behavior settings (inactivity timeout & lock on reload).
 */
export async function updateLocalLockPolicy(params: {
  inactivityTimeoutMinutes?: number;
  lockOnReload?: boolean;
}): Promise<LocalLockSummary> {
  const db = await ensureDatabaseOpen();
  const record = await db.security.get(DEVICE_LOCK_ID);
  if (!record || !record.enabled) {
    throw new Error("Local lock is not currently enabled.");
  }

  const nextRecord: LocalLockRecord = {
    ...record,
    inactivity_timeout_minutes:
      params.inactivityTimeoutMinutes ?? record.inactivity_timeout_minutes,
    lock_on_reload: params.lockOnReload ?? record.lock_on_reload,
    updated_at: new Date().toISOString(),
  };

  await db.security.put(nextRecord);
  return toSummary(nextRecord);
}

/**
 * Non-secret device metadata helpers (cached offline profile & lock prompt dismissal).
 */
export interface CachedDeviceProfile {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  lastVerifiedAt: string;
}

const CACHED_PROFILE_KEY = "cached_account_profile";
const DEVICE_PROFILE_STORAGE_KEY = "memora_active_device_profile_v1";
const LOCK_PROMPT_DISMISSED_KEY = "lock_setup_prompt_dismissed";

/**
 * Synchronously reads the non-secret active device profile pointer from localStorage
 * so offline boots immediately resolve the right account-scoped IndexedDB database.
 * Never stores journal content or auth secrets.
 */
export function readCachedDeviceProfileSync(): CachedDeviceProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DEVICE_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedDeviceProfile>;
    if (!parsed || typeof parsed !== "object" || (!parsed.email && !parsed.id)) {
      return null;
    }
    return {
      id: typeof parsed.id === "string" ? parsed.id : "",
      name: typeof parsed.name === "string" ? parsed.name : null,
      email: typeof parsed.email === "string" ? parsed.email : null,
      image: typeof parsed.image === "string" ? parsed.image : null,
      lastVerifiedAt:
        typeof parsed.lastVerifiedAt === "string"
          ? parsed.lastVerifiedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function saveCachedDeviceProfile(
  profile: CachedDeviceProfile
): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        DEVICE_PROFILE_STORAGE_KEY,
        JSON.stringify(profile)
      );
    } catch {
      // Ignore storage quota / private-browsing localStorage restrictions
    }
  }
  const db = await ensureDatabaseOpen();
  await db.meta.put({
    key: CACHED_PROFILE_KEY,
    value: profile,
    updated_at: new Date().toISOString(),
  });
}

export async function getCachedDeviceProfile(): Promise<CachedDeviceProfile | null> {
  const fromLocalStorage = readCachedDeviceProfileSync();
  if (fromLocalStorage) {
    return fromLocalStorage;
  }
  // Fallback for existing profiles saved before per-account DB scoping
  const db = await ensureDatabaseOpen("local");
  const record = await db.meta.get(CACHED_PROFILE_KEY);
  if (!record || typeof record.value !== "object" || record.value === null) {
    return null;
  }
  return record.value as CachedDeviceProfile;
}

export async function clearCachedDeviceProfile(): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(DEVICE_PROFILE_STORAGE_KEY);
    } catch {
      // Ignore localStorage restrictions
    }
  }
  try {
    const db = await ensureDatabaseOpen();
    await db.meta.delete(CACHED_PROFILE_KEY);
  } catch {
    // Best-effort cleanup
  }
  try {
    const legacyDb = await ensureDatabaseOpen("local");
    await legacyDb.meta.delete(CACHED_PROFILE_KEY);
  } catch {
    // Best-effort cleanup
  }
}

export async function isLockSetupPromptDismissed(): Promise<boolean> {
  const db = await ensureDatabaseOpen();
  const record = await db.meta.get(LOCK_PROMPT_DISMISSED_KEY);
  return record?.value === true;
}

export async function dismissLockSetupPrompt(): Promise<void> {
  const db = await ensureDatabaseOpen();
  await db.meta.put({
    key: LOCK_PROMPT_DISMISSED_KEY,
    value: true,
    updated_at: new Date().toISOString(),
  });
}
