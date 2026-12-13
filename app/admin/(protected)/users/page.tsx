import type { Metadata } from "next";
import {
  UsersManagerClient,
  type AdminUserRow,
} from "@/components/admin/UsersManagerClient";
import { requireAdminServer } from "@/lib/admin/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "إدارة المستخدمين | HomeGym Admin",
};

export default async function AdminUsersPage() {
  const ctx = await requireAdminServer(["super_admin", "moderator"]);
  const { data } = await ctx.supabase.rpc("admin_list_users", {
    p_search: null,
    p_plan: "all",
    p_activity: "all",
    p_date_from: null,
    p_date_to: null,
    p_limit: 20,
    p_offset: 0,
  });

  const parsed = (data as { total: number; users: AdminUserRow[] } | null) ?? {
    total: 0,
    users: [],
  };

  return (
    <UsersManagerClient
      initialUsers={parsed.users ?? []}
      initialTotal={parsed.total ?? 0}
    />
  );
}
