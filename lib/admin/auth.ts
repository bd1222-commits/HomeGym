import { redirect } from "next/navigation";
import {
  ADMIN_ROLE_LABELS,
  ADMIN_ROLE_LABELS_AR,
  getDefaultAdminRouteForRole,
  getPermissionsForRole,
  resolveAdminRole,
  type AdminPermissions,
} from "@/lib/admin/roles";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { AdminRole } from "@/types/database";

export {
  ADMIN_ROLE_LABELS,
  ADMIN_ROLE_LABELS_AR,
  getDefaultAdminRouteForRole,
  getPermissionsForRole,
  resolveAdminRole,
  type AdminPermissions,
};

export async function getAdminContext() {
  if (!getSupabaseEnv()) {
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, display_name, is_admin, admin_role, is_banned")
    .eq("id", user.id)
    .maybeSingle();

  const role = resolveAdminRole(profile);
  if (!role || !profile) return null;

  return {
    supabase,
    userId: user.id,
    displayName: profile.display_name || user.email?.split("@")[0] || "الأدمن",
    role,
    permissions: getPermissionsForRole(role),
  };
}

export async function requireAdminServer(allowedRoles?: AdminRole[]) {
  const ctx = await getAdminContext();
  if (!ctx) {
    redirect("/admin/login");
  }
  if (allowedRoles && !allowedRoles.includes(ctx.role)) {
    redirect(getDefaultAdminRouteForRole(ctx.role));
  }
  return ctx;
}
