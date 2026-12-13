import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/BrandLogo";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تسجيل دخول الإدارة | HomeGym Admin",
  description: "بوابة تسجيل الدخول المخصصة لإدارة منصة HomeGym.",
};

export default async function AdminLoginPage() {
  const isSupabaseConfigured = getSupabaseEnv() !== null;

  if (isSupabaseConfigured) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("is_admin")
        .eq("id", user.id)
        .maybeSingle();

      if (profile?.is_admin === true) {
        redirect("/admin");
      }
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[#0E1117] px-5 py-8 text-[#FFFFFF]">
      <div className="mb-6">
        <BrandLogo href="/" compact />
      </div>
      <div className="w-full max-w-md">
        <AdminLoginForm isSupabaseConfigured={isSupabaseConfigured} />
      </div>
    </main>
  );
}
