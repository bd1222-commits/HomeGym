"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Crown,
  Loader2,
  Sparkles,
  Tag,
} from "lucide-react";
import { trackAnalyticsEvent } from "@/lib/analytics";
import type { CmsContent } from "@/lib/cms";
import { TRACK_SHORT_LABELS } from "@/lib/onboarding";
import { useSavedOnboarding } from "@/lib/use-saved-onboarding";

interface PricingViewProps {
  pricingDisplay?: CmsContent["pricingDisplay"];
  promoOffers?: CmsContent["promoOffers"];
}

interface ProPlan {
  id: "monthly" | "quarterly" | "yearly";
  name: string;
  price: string;
  period: string;
  dailyCost: string;
  badge?: string;
  featured?: boolean;
  savings?: string;
}

const PRO_PLANS: ProPlan[] = [
  {
    id: "monthly",
    name: "شهري",
    price: "39 ر.س",
    period: "شهرياً",
    dailyCost: "1.30 ر.س / يوم",
  },
  {
    id: "quarterly",
    name: "ربع سنوي",
    price: "89 ر.س",
    period: "كل 3 أشهر",
    dailyCost: "0.99 ر.س / يوم",
    badge: "الأكثر اختياراً",
    featured: true,
    savings: "وفر 24%",
  },
  {
    id: "yearly",
    name: "سنوي",
    price: "249 ر.س",
    period: "سنوياً",
    dailyCost: "0.68 ر.س / يوم",
    badge: "الأوفر",
    savings: "وفر 47%",
  },
];

const PRO_BENEFITS = [
  "فتح جميع أيام وبرامج التمرين المتدرجة بدون قيود",
  "تخصيص ذكي يحترم حماية الركبة وأسفل الظهر والتمارين الصامتة",
  "تتبع متقدم للنقاط والسلسلة اليومية وترتيب التصنيف",
  "أولوية الانضمام لقائمة المدرب الشخصي المباشر",
];

export function PricingView({
  pricingDisplay,
  promoOffers,
}: PricingViewProps = {}) {
  const router = useRouter();
  const [selectedPlan, setSelectedPlan] = useState<ProPlan["id"]>("quarterly");
  const savedQuiz = useSavedOnboarding();
  const [proNotice, setProNotice] = useState(false);

  const [couponCode, setCouponCode] = useState("");
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [couponResult, setCouponResult] = useState<{
    valid: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    trackAnalyticsEvent("pricing_view");
  }, []);

  const dynamicPlans: ProPlan[] = PRO_PLANS.map((p) => {
    if (!pricingDisplay) return p;
    if (p.id === "monthly") {
      return {
        ...p,
        price: pricingDisplay.monthly.price || p.price,
        dailyCost: pricingDisplay.monthly.daily || p.dailyCost,
      };
    }
    if (p.id === "quarterly") {
      return {
        ...p,
        price: pricingDisplay.quarterly.price || p.price,
        dailyCost: pricingDisplay.quarterly.daily || p.dailyCost,
        savings: pricingDisplay.quarterly.savings || p.savings,
      };
    }
    return {
      ...p,
      price: pricingDisplay.yearly.price || p.price,
      dailyCost: pricingDisplay.yearly.daily || p.dailyCost,
      savings: pricingDisplay.yearly.savings || p.savings,
    };
  });

  const handleValidateCoupon = async () => {
    const clean = couponCode.trim();
    if (!clean) return;
    setCheckingCoupon(true);
    setCouponResult(null);
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: clean }),
      });
      const json = (await res.json()) as {
        valid: boolean;
        reason?: string;
        code?: string;
        discount_type?: "percentage" | "fixed";
        discount_value?: number;
      };
      if (json.valid) {
        const desc =
          json.discount_type === "percentage"
            ? `خصم ${json.discount_value}%`
            : `خصم ${json.discount_value} ر.س`;
        setCouponResult({
          valid: true,
          message: `تم التحقق من الكوبون (${json.code}): ${desc} جاهز عند التفعيل.`,
        });
      } else {
        setCouponResult({
          valid: false,
          message: json.reason || "الكوبون غير صالح أو منتهي الصلاحية.",
        });
      }
    } catch {
      setCouponResult({
        valid: false,
        message: "تعذّر التحقق من الكوبون حالياً.",
      });
    } finally {
      setCheckingCoupon(false);
    }
  };

  const handleProClick = () => {
    setProNotice(true);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Optional personalized banner if user completed onboarding */}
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

      {/* Heading */}
      <div className="space-y-2 text-center">
        <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-[#1A1F29] px-3.5 py-1 text-xs font-semibold text-[#C8FF00]">
          <Crown className="h-3.5 w-3.5" />
          <span>HomeGym PRO</span>
        </div>
        <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
          افتح التجربة الكاملة في منزلك
        </h1>
        <p className="text-sm text-[#9CA3AF]">
          استثمر في صحتك بأقل من كوب قهوة يومياً، أو ابدأ الآن بالخطة المجانية.
        </p>
      </div>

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

      {/* 3 PRO Plan Cards */}
      <div className="space-y-3">
        {dynamicPlans.map((plan) => {
          const isSelected = selectedPlan === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => {
                setSelectedPlan(plan.id);
                setProNotice(false);
              }}
              aria-pressed={isSelected}
              className={`relative flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border p-4 text-right transition-all ${
                isSelected
                  ? "border-[#C8FF00] bg-[#1A1F29] shadow-[0_0_0_1px_rgba(200,255,0,0.4)]"
                  : "border-white/10 bg-[#1A1F29]/80 hover:border-white/25"
              }`}
            >
              {plan.badge && (
                <span
                  className={`absolute -top-2.5 left-4 rounded-full px-3 py-0.5 text-[11px] font-bold ${
                    plan.featured
                      ? "bg-[#C8FF00] text-[#0E1117]"
                      : "border border-[#C8FF00]/40 bg-[#0E1117] text-[#C8FF00]"
                  }`}
                >
                  {plan.badge}
                </span>
              )}

              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-heading text-lg font-bold text-white">
                    {plan.name}
                  </span>
                  {plan.savings && (
                    <span className="rounded-lg bg-[#C8FF00]/15 px-2 py-0.5 text-[11px] font-semibold text-[#C8FF00]">
                      {plan.savings}
                    </span>
                  )}
                </div>
                <p className="font-numeric text-xs font-medium text-[#9CA3AF]">
                  يعادل {plan.dailyCost}
                </p>
              </div>

              <div className="text-left">
                <p className="font-numeric text-xl font-extrabold text-[#C8FF00]">
                  {plan.price}
                </p>
                <p className="text-xs text-[#9CA3AF]">{plan.period}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Coupon Validator */}
      <section className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4 space-y-2.5">
        <label className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <Tag className="h-3.5 w-3.5 text-[#C8FF00]" />
          هل لديك كوبون خصم؟
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            dir="ltr"
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
            placeholder="أدخل الرمز"
            className="font-numeric min-h-[40px] flex-1 rounded-xl border border-white/15 bg-[#0E1117] px-3 text-xs uppercase text-white"
          />
          <button
            type="button"
            disabled={checkingCoupon || !couponCode.trim()}
            onClick={() => void handleValidateCoupon()}
            className="min-h-[40px] cursor-pointer rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 text-xs font-bold text-[#C8FF00] disabled:opacity-40"
          >
            {checkingCoupon ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "تحقق"
            )}
          </button>
        </div>
        {couponResult && (
          <p
            className={`text-xs ${
              couponResult.valid ? "text-[#C8FF00]" : "text-red-300"
            }`}
          >
            {couponResult.message}
          </p>
        )}
      </section>

      {/* PRO Benefits */}
      <section className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4 sm:p-5">
        <h2 className="font-heading mb-3 text-base font-bold text-white">
          ماذا تحصل عليه مع HomeGym PRO؟
        </h2>
        <ul className="space-y-2.5">
          {PRO_BENEFITS.map((benefit) => (
            <li
              key={benefit}
              className="flex items-start gap-2.5 text-sm text-[#FFFFFF]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#C8FF00]" />
              <span>{benefit}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* PRO Activation Note (if tapped before payment integration in Phase 2) */}
      {proNotice && (
        <div className="rounded-2xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 p-4 text-sm leading-relaxed text-white">
          <p className="font-semibold text-[#C8FF00]">
            تفعيل باقات PRO قريباً!
          </p>
          <p className="mt-1 text-xs text-[#FFFFFF]/90">
            أنشئ حسابك المجاني الآن لحفظ خطتك والبدء فوراً بتمرين اليوم الأول
            مجاناً حتى تتفعّل بوابة الاشتراك.
          </p>
          <button
            type="button"
            onClick={() => router.push("/auth?mode=signup")}
            className="mt-3 inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#C8FF00] px-4 py-2 text-xs font-bold text-[#0E1117]"
          >
            <span>متابعة إنشاء الحساب</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Actions */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={handleProClick}
          className="flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3.5 text-base font-semibold text-[#0E1117] shadow-[0_8px_30px_rgba(200,255,0,0.22)] transition-transform active:scale-[0.98]"
        >
          <span>اشترك في باقة PRO ({PRO_PLANS.find((p) => p.id === selectedPlan)?.name})</span>
        </button>

        <Link
          href="/auth?mode=signup"
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-[#1A1F29] px-6 py-3 text-sm font-semibold text-white transition-colors hover:border-[#C8FF00]/50 hover:text-[#C8FF00]"
        >
          <span>أكمل بالخطة المجانية</span>
          <ArrowLeft className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
