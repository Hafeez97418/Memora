import { Suspense } from "react";
import type { Metadata } from "next";
import { InvitationAcceptView } from "@/components/shared/InvitationAcceptView";

export const metadata: Metadata = {
  title: "Timeline Invitation",
  description: "Review and accept a Memora shared timeline invitation.",
};

export function generateStaticParams() {
  return [{ token: "__shell__" }];
}

async function InvitationRouteResolver({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <InvitationAcceptView token={token} />;
}

export default function InvitationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen w-full items-center justify-center bg-background px-4">
          <div className="w-full max-w-[500px] rounded-[10px] border border-border bg-surface p-8 text-center text-sm text-text-secondary">
            Opening invitation…
          </div>
        </div>
      }
    >
      <InvitationRouteResolver params={params} />
    </Suspense>
  );
}
