import { NextResponse } from "next/server";
import {
  requireAuthenticatedUser,
  UnauthenticatedError,
} from "@/lib/auth/session";

export async function GET() {
  try {
    const user = await requireAuthenticatedUser();
    return NextResponse.json(
      { user },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { error: "Unable to verify session." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
