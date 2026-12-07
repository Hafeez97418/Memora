import "server-only";

export interface CloudinaryServerConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export const CLOUDINARY_ROOT_FOLDER = "memora";
export const CLOUDINARY_MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB ceiling for compressed images

let cachedConfig: CloudinaryServerConfig | null = null;

/**
 * Validates and returns Cloudinary server credentials from environment variables.
 * Never logs or exposes `CLOUDINARY_API_SECRET`.
 */
export function getCloudinaryServerConfig(): CloudinaryServerConfig {
  if (cachedConfig) return cachedConfig;

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  const missing: string[] = [];
  if (!cloudName) missing.push("CLOUDINARY_CLOUD_NAME");
  if (!apiKey) missing.push("CLOUDINARY_API_KEY");
  if (!apiSecret) missing.push("CLOUDINARY_API_SECRET");

  if (missing.length > 0) {
    throw new Error(
      `Missing required Cloudinary server environment variable(s): ${missing.join(", ")}`
    );
  }

  cachedConfig = {
    cloudName: cloudName!,
    apiKey: apiKey!,
    apiSecret: apiSecret!,
  };

  return cachedConfig;
}

/**
 * Builds the canonical server-controlled Cloudinary folder for a user's entry:
 * `memora/users/{userId}/entries/{entryId}`
 */
export function buildCloudinaryEntryFolder(
  userId: string,
  entryId: string
): string {
  return `${CLOUDINARY_ROOT_FOLDER}/users/${userId}/entries/${entryId}`;
}

/**
 * Builds the full deterministic Cloudinary public_id for an attachment:
 * `memora/users/{userId}/entries/{entryId}/{attachmentId}`
 */
export function buildCloudinaryAttachmentFullPublicId(
  userId: string,
  entryId: string,
  attachmentId: string
): string {
  return `${buildCloudinaryEntryFolder(userId, entryId)}/${attachmentId}`;
}

/**
 * Validates that a client-submitted `cloudinaryPublicId` belongs to Memora's
 * server-controlled namespace for the given entry and attachment.
 */
export function isValidMemoraAttachmentPublicId(
  publicId: string,
  entryId: string,
  attachmentId: string
): boolean {
  const pattern = new RegExp(
    `^${CLOUDINARY_ROOT_FOLDER}/users/[0-9a-f-]{36}/entries/${entryId}/${attachmentId}$`,
    "i"
  );
  return pattern.test(publicId);
}

/**
 * Validates that a `cloudinarySecureUrl` matches the configured Cloudinary cloud
 * and uses HTTPS image delivery.
 */
export function isValidConfiguredCloudinaryUrl(secureUrl: string): boolean {
  try {
    const config = getCloudinaryServerConfig();
    const parsed = new URL(secureUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.hostname !== "res.cloudinary.com") return false;
    return parsed.pathname.startsWith(`/${config.cloudName}/image/upload/`);
  } catch {
    return false;
  }
}
