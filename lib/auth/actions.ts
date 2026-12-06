"use server";

import { signIn, signOut } from "./auth";

export async function signInWithGoogle(redirectTo = "/dashboard") {
  const safeRedirect =
    redirectTo.startsWith("/") && !redirectTo.startsWith("//")
      ? redirectTo
      : "/dashboard";
  await signIn("google", { redirectTo: safeRedirect });
}

export async function signOutAccount(redirectTo = "/login") {
  const safeRedirect =
    redirectTo.startsWith("/") && !redirectTo.startsWith("//")
      ? redirectTo
      : "/login";
  await signOut({ redirectTo: safeRedirect });
}
