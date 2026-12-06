import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your Memora personal journal with Google.",
};

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen w-full items-center justify-center bg-background px-4">
          <div className="w-full max-w-[440px] rounded-[10px] border border-border bg-surface p-8 text-center text-sm text-text-secondary">
            Loading sign-in…
          </div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
