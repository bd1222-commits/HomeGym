"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Calendar, CheckCircle2, Clock, Crown } from "lucide-react";
import { GumroadPricingCards } from "@/components/GumroadPricingCards";
import { trackAnalyticsEvent } from "@/lib/analytics";
import {
  formatArabicDaysRemaining,
  inferActiveProPlanId,
  PRO_PLAN_MAP,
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

  const activePlanId = inferActiveProPlanId(accessState);
  const activePlan = activePlanId ? PRO_PLAN_MAP[activePlanId] : null;
  const formattedExpiryDate = accessState?.proExpiresAt
    ? new Intl.DateTimeFormat("ar-SA", {
        year: "numeric",
        month: "long",
        day: "numeric",
      }).format(new Date(accessState.proExpiresAt))
    : null;

  return (
    <div className="space-y-6 pb-8">
      {/* Current Active Pro Subscription Status Card */}
      {accessState?.hasActivePro && (
        <section className="space-y-3.5 rounded-2xl border-2 border-[#C8FF00]/50 bg-[#161B22] p-4 shadow-[0_0_28px_rgba(200,255,0,0.1)] sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C8FF00] text-[#0E1117]">
                <Crown className="h-5 w-5" />
              </span>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#C8FF00]/15 px-2.5 py-0.5 text-[11px] font-extrabold text-[#C8FF00]">
                    <CheckCircle2 className="h-3 w-3" />
                    <span>نشط حالياً</span>
                  </span>
                  {activePlan && (
                    <span className="rounded-full border border-white/15 bg-[#0E1117] px-2.5 py-0.5 text-[11px] font-bold text-white">
                      الباقة: {activePlan.nameAr}
                    </span>
                  )}
                </div>
                <h2 className="font-heading text-base font-extrabold text-white sm:text-lg">
                  اشتراكك في HomeGym PRO سارٍ ومفعّل
                </h2>
              </div>
            </div>

            <Link
              href="/dashboard"
              className="shrink-0 rounded-xl bg-[#C8FF00] px-3 py-1.5 text-xs font-extrabold text-[#0E1117] transition-transform active:scale-95"
            >
              لوحة اليوم
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
            <div className="rounded-xl border border-white/10 bg-[#0E1117] px-3 py-2.5">
              <span className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                <Clock className="h-3.5 w-3.5 text-[#C8FF00]" />
                <span>المدة المتبقية</span>
              </span>
              <p className="font-numeric mt-1 font-extrabold text-white">
                {accessState.proDaysRemaining !== null
                  ? formatArabicDaysRemaining(accessState.proDaysRemaining)
                  : "مفعّل"}
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0E1117] px-3 py-2.5">
              <span className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                <Calendar className="h-3.5 w-3.5 text-[#C8FF00]" />
                <span>تاريخ الانتهاء</span>
              </span>
              <p className="font-numeric mt-1 font-extrabold text-white">
                {formattedExpiryDate ?? "تفعيل دائم"}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Value Heading */}
      <div className="space-y-2.5 text-center">
        <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-[#C8FF00]/30 bg-[#161B22] px-3.5 py-1 text-xs font-bold text-[#C8FF00]">
          <Crown className="h-3.5 w-3.5" />
          <span>HomeGym PRO</span>
        </div>
        <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
          {accessState?.hasActivePro
            ? "حالة اشتراكك وخطط الترقية"
            : "افتح خطتك الكاملة للـ 30 يوماً"}
        </h1>
        <p className="text-sm leading-relaxed text-[#9CA3AF]">
          {accessState?.hasActivePro
            ? "تستفيد حالياً من كامل مميزات PRO بدون قيود. يمكنك استعراض باقتك الحالية أو الترقية إلى مدة أطول."
            : "استثمر في صحتك مع وصول شامل لجميع التمارين والمجتمع والتحديات بدون معدات — اختر المدة المناسبة لك."}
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
      <GumroadPricingCards
        userId={userId}
        userEmail={userEmail}
        accessState={accessState}
      />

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
