import { redirect } from "next/navigation";
import { BottomNav } from "@/components/BottomNav";
import { OnboardingSync } from "@/components/OnboardingSync";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!getSupabaseEnv()) {
    redirect("/auth");
  }

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/auth");
  }

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-hidden bg-[#0E1117] pb-28 text-[#FFFFFF]">
      <OnboardingSync userId={user.id} />
      {children}
      <BottomNav />
    </div>
  );
}
