"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Clock, Crown } from "lucide-react";
import { GumroadPricingCards } from "@/components/GumroadPricingCards";
import { trackAnalyticsEvent } from "@/lib/analytics";
import {
  formatArabicDaysRemaining,
  type SubscriptionAccessState,
} from "@/lib/subscriptions";

interface PricingViewProps {
  userId?: string | null;
  userEmail?: string | null;
  accessState?: SubscriptionAccessState | null;
}

export function PricingView({
  userId = null,
  userEmail = null,
  accessState = null,
}: PricingViewProps = {}) {
  useEffect(() => {
    trackAnalyticsEvent("pricing_view");
  }, []);

  return (
    <div className="space-y-6 pb-8">

      {/* Current Subscription Status Banner if logged in */}
      {accessState?.hasActivePro && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-white">
            <Crown className="h-4 w-4 shrink-0 text-[#C8FF00]" />
            <span>
              اشتراكك <strong className="text-[#C8FF00]">Pro نشط حالياً</strong>
              {accessState.proDaysRemaining !== null &&
                ` • متبقي ${formatArabicDaysRemaining(accessState.proDaysRemaining)}`}
              . يمكنك التمديد في أي وقت وتُضاف المدة فوق تاريخ انتهائك الحالي.
            </span>
          </div>
          <Link
            href="/dashboard"
            className="shrink-0 rounded-lg bg-[#C8FF00] px-2.5 py-1.5 font-bold text-[#0E1117]"
          >
            لوحة اليوم
          </Link>
        </div>
      )}

      {/* Value Heading */}
      <div className="space-y-2.5 text-center">
        <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-[#C8FF00]/30 bg-[#161B22] px-3.5 py-1 text-xs font-bold text-[#C8FF00]">
          <Crown className="h-3.5 w-3.5" />
          <span>HomeGym PRO</span>
        </div>
        <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
          افتح خطتك الكاملة للـ 30 يوماً
        </h1>
        <p className="text-sm leading-relaxed text-[#9CA3AF]">
          استثمر في صحتك مع وصول شامل لجميع التمارين والمجتمع والتحديات بدون
          معدات — اختر المدة المناسبة لك.
        </p>
      </div>

      {/* 24h Trial Note */}
      {!accessState?.hasActivePro && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#161B22] px-4 py-3 text-xs text-[#9CA3AF]">
          <Clock className="h-4 w-4 shrink-0 text-[#C8FF00]" />
          <span>
            يحصل كل حساب جديد على{" "}
            <strong className="text-white">تجربة مجانية لمدة 24 ساعة</strong>{" "}
            تشمل تمرين اليوم الأول الكامل و5 رسائل مجانية.
          </span>
        </div>
      )}

      {/* Professional Gumroad Pricing Cards (No Coupon Code Input) */}
      <GumroadPricingCards userId={userId} userEmail={userEmail} />

      {!userId && (
        <Link
          href="/auth?mode=signup"
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-[#161B22] px-6 py-3 text-sm font-semibold text-white transition-colors hover:border-[#C8FF00]/50 hover:text-[#C8FF00]"
        >
          <span>أو ابدأ التجربة المجانية (24 ساعة / اليوم الأول)</span>
          <ArrowLeft className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}
