import { AdminShell } from "@/components/admin/AdminShell";
import { requireAdminServer } from "@/lib/admin/auth";

export const dynamic = "force-dynamic";

export default async function AdminProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireAdminServer();

  return (
    <AdminShell
      displayName={ctx.displayName}
      role={ctx.role}
      permissions={ctx.permissions}
    >
      {children}
    </AdminShell>
  );
}
