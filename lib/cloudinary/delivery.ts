export type CloudinaryDeliveryPreset = "thumbnail" | "card" | "full";

const DELIVERY_TRANSFORMS: Record<CloudinaryDeliveryPreset, string> = {
  thumbnail: "c_limit,w_320,f_auto,q_auto:good",
  card: "c_limit,w_640,f_auto,q_auto:good",
  full: "c_limit,w_1920,f_auto,q_auto:good",
};

const CLOUDINARY_HOST = "res.cloudinary.com";

/**
 * Returns true if `url` is a secure HTTPS Cloudinary delivery URL.
 */
export function isCloudinarySecureUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" && parsed.hostname === CLOUDINARY_HOST
    );
  } catch {
    return false;
  }
}

/**
 * Injects responsive Cloudinary delivery transformations onto a stored `secure_url`
 * without altering the underlying asset or local Dexie Blob.
 *
 * Non-Cloudinary URLs are returned unchanged.
 */
export function buildCloudinaryDeliveryUrl(
  secureUrl: string | null | undefined,
  preset: CloudinaryDeliveryPreset = "full"
): string {
  if (!secureUrl) return "";
  if (!isCloudinarySecureUrl(secureUrl)) return secureUrl;

  const marker = "/image/upload/";
  const idx = secureUrl.indexOf(marker);
  if (idx === -1) return secureUrl;

  const prefix = secureUrl.slice(0, idx + marker.length);
  const suffix = secureUrl.slice(idx + marker.length);

  // Avoid duplicating transforms if already transformed
  if (suffix.startsWith("c_limit,")) {
    return secureUrl;
  }

  return `${prefix}${DELIVERY_TRANSFORMS[preset]}/${suffix}`;
}
