import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  requireAuthenticatedAccount,
} from "@/lib/auth/authorization";
import { parseJsonBody } from "@/lib/validation/common";
import { cloudinarySignRequestSchema } from "@/lib/validation/cloudinary";
import { createSignedAttachmentUpload } from "@/lib/cloudinary/sign-service";

export async function POST(request: Request) {
  try {
    const account = await requireAuthenticatedAccount();
    const body = await parseJsonBody(request, cloudinarySignRequestSchema);

    const signed = await createSignedAttachmentUpload(account.id, body);

    return NextResponse.json(signed, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
