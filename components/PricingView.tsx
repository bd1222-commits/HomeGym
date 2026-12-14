"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Clock, Crown, Sparkles } from "lucide-react";
import { SpaceremitCheckout } from "@/components/SpaceremitCheckout";
import { trackAnalyticsEvent } from "@/lib/analytics";
import type { CmsContent } from "@/lib/cms";
import { TRACK_SHORT_LABELS } from "@/lib/onboarding";
import {
  formatArabicDaysRemaining,
  type SubscriptionAccessState,
} from "@/lib/subscriptions";
import { useSavedOnboarding } from "@/lib/use-saved-onboarding";

interface PricingViewProps {
  promoOffers?: CmsContent["promoOffers"];
  userId?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  accessState?: SubscriptionAccessState | null;
}

export function PricingView({
  promoOffers,
  userId = null,
  userEmail = null,
  userName = null,
  accessState = null,
}: PricingViewProps = {}) {
  const savedQuiz = useSavedOnboarding();

  useEffect(() => {
    trackAnalyticsEvent("pricing_view");
  }, []);

  return (
    <div className="space-y-6 pb-8">
      {savedQuiz && (
        <div className="flex items-center gap-3 rounded-2xl border border-[#C8FF00]/30 bg-[#1A1F29] px-4 py-3 text-sm">
          <Sparkles className="h-5 w-5 shrink-0 text-[#C8FF00]" />
          <p className="leading-snug text-white">
            خطتك في مسار{" "}
            <span className="font-bold text-[#C8FF00]">
              {TRACK_SHORT_LABELS[savedQuiz.track]}
            </span>{" "}
            جاهزة لك يا <span className="font-bold">{savedQuiz.display_name}</span>!
          </p>
        </div>
      )}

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

      {/* Heading */}
      <div className="space-y-2 text-center">
        <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-[#1A1F29] px-3.5 py-1 text-xs font-semibold text-[#C8FF00]">
          <Crown className="h-3.5 w-3.5" />
          <span>HomeGym PRO</span>
        </div>
        <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
          اختر باقة Pro المناسبة لك
        </h1>
        <p className="text-sm text-[#9CA3AF]">
          كل الباقات تفتح جميع مميزات HomeGym PRO بالكامل — الفرق فقط في مدة الاشتراك ونسبة التوفير.
        </p>
      </div>

      {/* 24h Trial Note */}
      {!accessState?.hasActivePro && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#1A1F29] px-4 py-3 text-xs text-[#9CA3AF]">
          <Clock className="h-4 w-4 shrink-0 text-[#C8FF00]" />
          <span>
            يحصل كل حساب جديد على <strong className="text-white">تجربة مجانية لمدة 24 ساعة</strong> تشمل تمرين اليوم الأول الكامل و5 رسائل في الدردشة العامة.
          </span>
        </div>
      )}

      {/* Promo Offer Banner from CMS */}
      {promoOffers?.enabled && promoOffers.title && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-xs">
          <div>
            <span className="font-bold text-[#C8FF00]">{promoOffers.badge}: </span>
            <span className="text-white">{promoOffers.title}</span>
          </div>
          {promoOffers.discount_text && (
            <span className="font-semibold text-[#C8FF00]">
              {promoOffers.discount_text}
            </span>
          )}
        </div>
      )}

      {/* SpaceRemit Checkout (Plans + Payment) */}
      <SpaceremitCheckout
        userId={userId}
        userEmail={userEmail}
        userName={userName}
      />

      {!userId && (
        <Link
          href="/auth?mode=signup"
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-[#1A1F29] px-6 py-3 text-sm font-semibold text-white transition-colors hover:border-[#C8FF00]/50 hover:text-[#C8FF00]"
        >
          <span>أو ابدأ التجربة المجانية (24 ساعة / اليوم الأول)</span>
          <ArrowLeft className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}
