import {
  AuditLogsClient,
  type EnrichedAuditLog,
} from "@/components/admin/AuditLogsClient";
import { requireAdminServer } from "@/lib/admin/auth";
import type { AdminAuditLog } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  const { supabase } = await requireAdminServer(["super_admin"]);

  const [{ data: logRows, count }, { data: adminProfiles }] = await Promise.all(
    [
      supabase
        .from("admin_audit_logs")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(0, 19),
      supabase
        .from("profiles")
        .select("id, display_name")
        .or("is_admin.eq.true,admin_role.not.is.null"),
    ]
  );

  const adminMap = new Map(
    (adminProfiles ?? []).map((a) => [a.id, a.display_name])
  );

  const initialLogs: EnrichedAuditLog[] = ((logRows ?? []) as AdminAuditLog[]).map(
    (l) => ({
      ...l,
      admin_name: l.admin_id ? adminMap.get(l.admin_id) ?? null : null,
    })
  );

  return (
    <AuditLogsClient
      initialLogs={initialLogs}
      initialTotal={count ?? 0}
      adminOptions={adminProfiles ?? []}
    />
  );
}
