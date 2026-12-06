import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { AppLockProvider } from "@/components/security/AppLockProvider";
import { SyncProvider } from "@/components/sync/SyncProvider";
import { ConflictResolverDialog } from "@/components/sync/ConflictResolverDialog";

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppLockProvider>
      <SyncProvider>
        <DashboardLayout>{children}</DashboardLayout>
        <ConflictResolverDialog />
      </SyncProvider>
    </AppLockProvider>
  );
}
