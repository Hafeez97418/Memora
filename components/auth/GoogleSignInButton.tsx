"use client";

import * as React from "react";
import { signIn } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface GoogleSignInButtonProps {
  callbackUrl?: string;
  onError?: (message: string) => void;
  className?: string;
}

export function GoogleSignInButton({
  callbackUrl = "/dashboard",
  onError,
  className,
}: GoogleSignInButtonProps) {
  const [isLoading, setIsLoading] = React.useState(false);

  const handleGoogleSignIn = async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      onError?.(
        "You appear to be offline. Connect to the internet to sign in with Google, or continue to your local notebook."
      );
      return;
    }

    setIsLoading(true);
    try {
      const safeCallback =
        callbackUrl.startsWith("/") && !callbackUrl.startsWith("//")
          ? callbackUrl
          : "/dashboard";
      await signIn("google", { callbackUrl: safeCallback });
    } catch {
      setIsLoading(false);
      onError?.(
        "Unable to start Google sign-in right now. Please try again in a moment."
      );
    }
  };

  return (
    <Button
      type="button"
      size="lg"
      disabled={isLoading}
      onClick={handleGoogleSignIn}
      className={className}
    >
      {isLoading ? (
        <Loader2
          data-icon="inline-start"
          className="motion-safe:animate-spin"
          aria-hidden="true"
        />
      ) : (
        <svg
          data-icon="inline-start"
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="size-4"
        >
          <path
            fill="currentColor"
            d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.48-1.71 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.44l2.53-2.44C16.79 4.1 14.68 3.2 12.17 3.2 7.21 3.2 3.2 7.21 3.2 12.5s4.01 9.3 8.97 9.3c5.18 0 8.61-3.64 8.61-8.77 0-.59-.07-1.26-.18-1.93z"
          />
        </svg>
      )}
      <span>{isLoading ? "Connecting to Google…" : "Continue with Google"}</span>
    </Button>
  );
}
