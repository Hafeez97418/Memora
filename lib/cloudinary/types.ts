export interface CloudinarySignedUploadRequest {
  entryId: string;
  attachmentId: string;
  mimeType: string;
  fileSizeBytes: number;
  width?: number;
  height?: number;
}

export interface CloudinarySignedUploadResponse {
  cloudName: string;
  apiKey: string;
  uploadUrl: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  fullPublicId: string;
  resourceType: "image";
  overwrite: true;
  uniqueFilename: false;
}

export interface CloudinaryUploadApiResponse {
  public_id: string;
  secure_url: string;
  resource_type: string;
  format?: string;
  width?: number;
  height?: number;
  bytes?: number;
  created_at?: string;
}

export interface CloudinaryDeleteAssetResult {
  publicId: string;
  deleted: boolean;
  result: string;
}
