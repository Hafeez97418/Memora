/**
 * Browser Web Crypto API helpers for local PIN / passphrase lock verification.
 *
 * Security note: This derives a non-reversible PBKDF2-SHA256 verifier for
 * an application-level access-control overlay. It does NOT encrypt IndexedDB
 * journal records at rest.
 */

export const PBKDF2_ITERATIONS = 210_000;
const SALT_BYTE_LENGTH = 16;
const DERIVED_KEY_BITS = 256;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isWebCryptoAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.crypto !== "undefined" &&
    typeof window.crypto.getRandomValues === "function" &&
    typeof window.crypto.subtle !== "undefined"
  );
}

/**
 * Generates a unique cryptographically secure random salt (base64).
 */
export function generateRandomSaltBase64(): string {
  if (!isWebCryptoAvailable()) {
    throw new Error("Web Crypto API is not available in this browser context.");
  }
  const saltBytes = new Uint8Array(SALT_BYTE_LENGTH);
  window.crypto.getRandomValues(saltBytes);
  return bytesToBase64(saltBytes);
}

/**
 * Derives a PBKDF2-SHA256 verification digest from a user PIN or passphrase
 * and a unique random salt. Never logs or exposes raw credentials.
 */
export async function deriveLockVerifier(
  credential: string,
  saltBase64: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  if (!isWebCryptoAvailable()) {
    throw new Error("Web Crypto API is not available in this browser context.");
  }

  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    encoder.encode(credential),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const saltBytes = base64ToBytes(saltBase64);
  const saltBuffer = new ArrayBuffer(saltBytes.byteLength);
  new Uint8Array(saltBuffer).set(saltBytes);

  const derivedBits = await window.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBuffer,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    DERIVED_KEY_BITS
  );

  return bytesToBase64(new Uint8Array(derivedBits));
}

/**
 * Constant-time byte comparison for base64-encoded verifiers.
 */
export function verifyDigestMatch(
  candidateBase64: string,
  expectedBase64: string
): boolean {
  try {
    const a = base64ToBytes(candidateBase64);
    const b = base64ToBytes(expectedBase64);

    if (a.length !== b.length) {
      return false;
    }

    let diff = 0;
    for (let i = 0; i < a.length; i += 1) {
      diff |= a[i] ^ b[i];
    }
    return diff === 0;
  } catch {
    return false;
  }
}
