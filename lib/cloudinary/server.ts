import "server-only";

import { v2 as cloudinary } from "cloudinary";
import {
  buildCloudinaryAttachmentFullPublicId,
  buildCloudinaryEntryFolder,
  getCloudinaryServerConfig,
} from "./config";
import type {
  CloudinaryDeleteAssetResult,
  CloudinarySignedUploadResponse,
} from "./types";

let isSdkConfigured = false;

/**
 * Lazily initializes the official Cloudinary v2 server SDK with HTTPS enforcement.
 */
export function getCloudinarySdk() {
  const config = getCloudinaryServerConfig();
  if (!isSdkConfigured) {
    cloudinary.config({
      cloud_name: config.cloudName,
      api_key: config.apiKey,
      api_secret: config.apiSecret,
      secure: true,
    });
    isSdkConfigured = true;
  }
  return { cloudinary, config };
}

/**
 * Generates signed direct-upload parameters using Cloudinary's official SDK
 * (`cloudinary.utils.api_sign_request`). Never returns `api_secret`.
 */
export function generateSignedUploadParams(params: {
  userId: string;
  entryId: string;
  attachmentId: string;
  timestampSeconds?: number;
}): CloudinarySignedUploadResponse {
  const { cloudinary: sdk, config } = getCloudinarySdk();
  const timestamp = params.timestampSeconds ?? Math.floor(Date.now() / 1000);
  const folder = buildCloudinaryEntryFolder(params.userId, params.entryId);
  const publicId = params.attachmentId;
  const fullPublicId = buildCloudinaryAttachmentFullPublicId(
    params.userId,
    params.entryId,
    params.attachmentId
  );

  // Every signed parameter included here MUST be sent verbatim in the browser FormData
  const paramsToSign: Record<string, string | number | boolean> = {
    folder,
    overwrite: "true",
    public_id: publicId,
    timestamp,
    unique_filename: "false",
  };

  const signature = sdk.utils.api_sign_request(paramsToSign, config.apiSecret);

  return {
    cloudName: config.cloudName,
    apiKey: config.apiKey,
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(
      config.cloudName
    )}/image/upload`,
    timestamp,
    signature,
    folder,
    publicId,
    fullPublicId,
    resourceType: "image",
    overwrite: true,
    uniqueFilename: false,
  };
}

/**
 * Destroys an image asset in Cloudinary strictly server-side using the stored
 * `cloudinary_public_id`. Idempotent: both `"ok"` and `"not found"` are treated
 * as safely deleted.
 */
export async function destroyCloudinaryAsset(
  publicId: string
): Promise<CloudinaryDeleteAssetResult> {
  const { cloudinary: sdk } = getCloudinarySdk();
  const response = (await sdk.uploader.destroy(publicId, {
    resource_type: "image",
    invalidate: true,
  })) as { result?: string };

  const result = response?.result ?? "unknown";
  const deleted = result === "ok" || result === "not found";

  return {
    publicId,
    deleted,
    result,
  };
}
