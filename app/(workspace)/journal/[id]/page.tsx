import { Suspense } from "react";
import type { Metadata } from "next";
import { EntryWorkspace } from "@/components/journal/EntryWorkspace";

export const metadata: Metadata = {
  title: "Journal Entry",
};

export function generateStaticParams() {
  return [{ id: "__shell__" }];
}

async function EntryRouteResolver({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <EntryWorkspace entryId={id} />;
}

export default function JournalEntryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-[740px] rounded-[10px] border border-border bg-surface p-8 text-sm text-text-secondary">
          Opening entry...
        </div>
      }
    >
      <EntryRouteResolver params={params} />
    </Suspense>
  );
}
