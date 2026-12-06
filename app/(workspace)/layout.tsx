import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { AppLockProvider } from "@/components/security/AppLockProvider";

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppLockProvider>
      <DashboardLayout>{children}</DashboardLayout>
    </AppLockProvider>
  );
}
