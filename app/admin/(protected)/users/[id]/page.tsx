import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  UserDetailClient,
  type UserDetailPayload,
} from "@/components/admin/UserDetailClient";
import { requireAdminServer } from "@/lib/admin/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تفاصيل المستخدم | HomeGym Admin",
};

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireAdminServer(["super_admin", "moderator"]);
  const { data, error } = await ctx.supabase.rpc("admin_get_user_detail", {
    p_user_id: id,
  });

  if (error || !data) {
    notFound();
  }

  const hasServiceRoleKey = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );

  return (
    <UserDetailClient
      initialDetail={data as UserDetailPayload}
      callerRole={ctx.role}
      hasServiceRoleKey={hasServiceRoleKey}
    />
  );
}
