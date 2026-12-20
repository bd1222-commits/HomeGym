import Link from "next/link";
import { ArrowRight, Crown, Lock } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { GumroadPricingCards } from "@/components/GumroadPricingCards";
import type { SubscriptionAccessState } from "@/lib/subscriptions";

interface SubscriptionPaywallProps {
  userId: string;
  userEmail?: string | null;
  userName?: string | null;
  accessState?: SubscriptionAccessState | null;
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
  showBrandHeader?: boolean;
}

export function SubscriptionPaywall({
  userId,
  userEmail = null,
  accessState = null,
  title = "اشترك في HomeGym PRO للمتابعة",
  description = "انتهت مدة التجربة المجانية (اليوم الأول / 24 ساعة) أو تحاول فتح محتوى مخصص لمشتركي Pro. اختر الباقة المناسبة وفعّل اشتراكك فوراً.",
  backHref = "/dashboard",
  backLabel = "العودة إلى الرئيسية",
  showBrandHeader = true,
}: SubscriptionPaywallProps) {
  return (
    <main className="mx-auto w-full max-w-lg space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      {showBrandHeader && (
        <header className="flex items-center justify-between">
          <BrandLogo href="/dashboard" compact />
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#161B22] px-3 py-1.5 text-xs font-semibold text-[#9CA3AF] hover:text-white"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>{backLabel}</span>
          </Link>
        </header>
      )}

      <section className="space-y-3 rounded-2xl border border-[#C8FF00]/30 bg-[#161B22] p-5 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0E1117] text-[#C8FF00]">
          <Lock className="h-7 w-7" />
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#C8FF00]/15 px-3 py-1 text-[11px] font-bold text-[#C8FF00]">
          <Crown className="h-3.5 w-3.5" />
          <span>HomeGym PRO</span>
        </div>
        <h1 className="font-heading text-xl font-extrabold text-white sm:text-2xl">
          {title}
        </h1>
        <p className="text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
          {description}
        </p>
      </section>

      <GumroadPricingCards
        userId={userId}
        userEmail={userEmail}
        accessState={accessState}
      />
    </main>
  );
}
