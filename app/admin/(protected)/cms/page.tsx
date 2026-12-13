import { CmsManagerClient } from "@/components/admin/CmsManagerClient";
import { requireAdminServer } from "@/lib/admin/auth";
import type { AppSetting } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminCmsPage() {
  const { supabase } = await requireAdminServer([
    "super_admin",
    "content_manager",
  ]);

  const { data } = await supabase
    .from("app_settings")
    .select("*")
    .order("key", { ascending: true });

  return <CmsManagerClient initialSettings={(data ?? []) as AppSetting[]} />;
}
