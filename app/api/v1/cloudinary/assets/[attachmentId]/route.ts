import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import { attachmentIdParamSchema } from "@/lib/validation/attachments";
import { deleteAttachmentAndCloudAsset } from "@/lib/cloudinary/cleanup-service";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ attachmentId: string }> }
) {
  try {
    const account = await requireAuthenticatedAccount();
    const rawParams = await context.params;
    const { attachmentId } = attachmentIdParamSchema.parse(rawParams);

    const result = await deleteAttachmentAndCloudAsset(
      account.id,
      attachmentId
    );

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
