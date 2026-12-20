import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { PricingView } from "@/components/PricingView";
import { getSubscriptionAccessState } from "@/lib/subscriptions";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "خطط الاشتراك | HomeGym PRO",
  description:
    "اختر إحدى باقات HomeGym PRO (السنوي، الربع سنوي، أو الشهري) وفعّل اشتراكك فوراً.",
};

export default async function PricingPage() {
  let userId: string | null = null;
  let userEmail: string | null = null;
  let accessState = null;

  if (getSupabaseEnv()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      userId = user.id;
      userEmail = user.email ?? null;
      const { data: profileRow } = await supabase
        .from("profiles")
        .select(
          "display_name, is_pro, pro_expires_at, pro_plan, trial_started_at, created_at, free_messages_used"
        )
        .eq("id", user.id)
        .maybeSingle();

      if (profileRow) {
        accessState = getSubscriptionAccessState(profileRow);
      }
    }
  }

  return (
    <main className="min-h-dvh bg-[#0E1117] text-[#FFFFFF]">
      <div className="mx-auto w-full max-w-lg px-4 py-5 sm:px-6 sm:py-7">
        <header className="mb-6 flex items-center justify-between">
          <BrandLogo compact />
          <Link
            href={userId ? "/dashboard" : "/onboarding"}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#161B22] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] transition-colors hover:text-white"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>{userId ? "لوحة اليوم" : "الاختبار"}</span>
          </Link>
        </header>

        <PricingView
          userId={userId}
          userEmail={userEmail}
          accessState={accessState}
        />
      </div>
    </main>
  );
}
