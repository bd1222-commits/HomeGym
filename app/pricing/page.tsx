import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { PricingView } from "@/components/PricingView";
import { getPublishedCmsSettings } from "@/lib/cms";
import { getSubscriptionAccessState } from "@/lib/subscriptions";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "خطط الاشتراك | HomeGym PRO",
  description:
    "اختر إحدى باقات HomeGym PRO (شهري، ربع سنوي، أو سنوي) واشترك فوراً عبر SpaceRemit.",
};

export default async function PricingPage() {
  const cms = await getPublishedCmsSettings();

  let userId: string | null = null;
  let userEmail: string | null = null;
  let userName: string | null = null;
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

      userName =
        profileRow?.display_name?.trim() ||
        (typeof user.user_metadata?.display_name === "string"
          ? user.user_metadata.display_name.trim()
          : "") ||
        user.email?.split("@")[0] ||
        null;

      if (profileRow) {
        accessState = getSubscriptionAccessState(profileRow);
      }
    }
  }

  return (
    <main className="min-h-dvh bg-[#0E1117] text-[#FFFFFF]">
      <div className="mx-auto w-full max-w-lg px-5 py-5 sm:px-6 sm:py-7">
        <header className="mb-6 flex items-center justify-between">
          <BrandLogo compact />
          <Link
            href={userId ? "/dashboard" : "/onboarding"}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] transition-colors hover:text-white"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>{userId ? "لوحة اليوم" : "الاختبار"}</span>
          </Link>
        </header>

        <PricingView
          promoOffers={cms.promoOffers}
          userId={userId}
          userEmail={userEmail}
          userName={userName}
          accessState={accessState}
        />
      </div>
    </main>
  );
}
