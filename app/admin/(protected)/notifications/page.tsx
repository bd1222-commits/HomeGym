import { NotificationsManagerClient } from "@/components/admin/NotificationsManagerClient";
import { requireAdminServer } from "@/lib/admin/auth";
import type { NotificationItem } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  const { supabase } = await requireAdminServer(["super_admin"]);

  const { data, count } = await supabase
    .from("notifications")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(0, 19);

  return (
    <NotificationsManagerClient
      initialNotifications={(data ?? []) as NotificationItem[]}
      initialTotal={count ?? 0}
    />
  );
}
