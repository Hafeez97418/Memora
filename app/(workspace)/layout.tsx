import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { AppLockProvider } from "@/components/security/AppLockProvider";
import { SyncProvider } from "@/components/sync/SyncProvider";
import { ConflictResolverDialog } from "@/components/sync/ConflictResolverDialog";
import { TimelineProvider } from "@/components/timelines/TimelineProvider";

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppLockProvider>
      <SyncProvider>
        <TimelineProvider>
          <DashboardLayout>{children}</DashboardLayout>
          <ConflictResolverDialog />
        </TimelineProvider>
      </SyncProvider>
    </AppLockProvider>
  );
}
