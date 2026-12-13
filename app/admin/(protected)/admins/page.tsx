import {
  AdminsRbacClient,
  type AdminMemberRow,
} from "@/components/admin/AdminsRbacClient";
import { requireAdminServer } from "@/lib/admin/auth";

export const dynamic = "force-dynamic";

export default async function AdminRbacPage() {
  const { supabase, userId } = await requireAdminServer(["super_admin"]);

  const { data } = await supabase.rpc("admin_list_users", {
    p_search: null,
    p_plan: "all",
    p_activity: "all",
    p_date_from: null,
    p_date_to: null,
    p_limit: 200,
    p_offset: 0,
  });

  const allUsers =
    (data as { users?: AdminMemberRow[] } | null)?.users ?? [];
  const currentAdmins = allUsers.filter(
    (u) => u.is_admin || u.admin_role !== null
  );

  return (
    <AdminsRbacClient initialAdmins={currentAdmins} currentUserId={userId} />
  );
}
