"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Crown,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  buildGumroadCheckoutUrl,
  formatArabicDaysRemaining,
  getSubscriptionAccessState,
  PRO_PLAN_MAP,
  PRO_PLANS,
  PRO_UNIFIED_BENEFITS,
  type ProPlanId,
} from "@/lib/subscriptions";

export interface GumroadPricingCardsProps {
  userId?: string | null;
  userEmail?: string | null;
  showBenefits?: boolean;
  onRefreshedActive?: () => void;
}

export function GumroadPricingCards({
  userId = null,
  userEmail = null,
  showBenefits = true,
  onRefreshedActive,
}: GumroadPricingCardsProps) {
  const router = useRouter();
  const [selectedPlanId, setSelectedPlanId] = useState<ProPlanId>("monthly");
  const [refreshing, setRefreshing] = useState(false);
  const [statusNote, setStatusNote] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const selectedPlan = PRO_PLAN_MAP[selectedPlanId];
  const selectedCheckoutHref = userId
    ? buildGumroadCheckoutUrl(selectedPlan.id, {
        id: userId,
        email: userEmail,
      })
    : "/auth?mode=signup";

  const handleRefreshSubscription = async () => {
    if (refreshing) return;

    if (!userId) {
      router.push("/auth?mode=signin");
      return;
    }

    setRefreshing(true);
    setStatusNote(null);

    try {
      const supabase = createClient();
      const { data: profileRow, error } = await supabase
        .from("profiles")
        .select(
          "is_pro, pro_expires_at, pro_plan, trial_started_at, created_at, free_messages_used"
        )
        .eq("id", userId)
        .maybeSingle();

      if (error || !profileRow) {
        setStatusNote({
          type: "error",
          text: "تعذّر تحديث حالة الاشتراك حالياً. حاول مرة أخرى.",
        });
        return;
      }

      const access = getSubscriptionAccessState(profileRow);
      router.refresh();

      if (access.hasActivePro) {
        setStatusNote({
          type: "success",
          text: `تم تفعيل اشتراك HomeGym PRO بنجاح${
            access.proDaysRemaining !== null
              ? ` • متبقي ${formatArabicDaysRemaining(access.proDaysRemaining)}`
              : ""
          }.`,
        });
        onRefreshedActive?.();
      } else {
        setStatusNote({
          type: "info",
          text: "لم يصل تأكيد الدفع بعد. إذا أكملت الدفع للتو انتظر بضع ثوانٍ ثم أعد الضغط.",
        });
      }
    } catch {
      setStatusNote({
        type: "error",
        text: "تعذّر الاتصال بالخادم للتحقق من الاشتراك.",
      });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Unified PRO Benefits Card */}
      {showBenefits && (
        <section className="rounded-2xl border border-white/10 bg-[#161B22] p-4 sm:p-5">
          <h2 className="font-heading mb-3.5 flex items-center gap-2 text-sm font-extrabold text-white sm:text-base">
            <Crown className="h-4 w-4 shrink-0 text-[#C8FF00]" />
            <span>مميزات HomeGym PRO الموحدة في كل الباقات</span>
          </h2>
          <ul className="space-y-2.5">
            {PRO_UNIFIED_BENEFITS.map((benefit) => (
              <li
                key={benefit}
                className="flex items-start gap-2.5 text-xs leading-relaxed text-[#FFFFFF] sm:text-sm"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#C8FF00]" />
                <span>{benefit}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Interactive Plan Switcher (Monthly First) */}
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="التنقل بين باقات الاشتراك"
          className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-[#161B22] p-1.5"
        >
          {PRO_PLANS.map((plan) => {
            const isSelected = selectedPlanId === plan.id;

            return (
              <button
                key={plan.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedPlanId(plan.id)}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl px-2 py-2.5 text-center transition-all ${
                  isSelected
                    ? "bg-[#C8FF00] text-[#0E1117] shadow-[0_4px_16px_rgba(200,255,0,0.22)]"
                    : "text-[#9CA3AF] hover:bg-white/5 hover:text-white"
                }`}
              >
                <span className="text-xs font-extrabold sm:text-sm">
                  {plan.nameAr}
                </span>
                <span
                  className={`font-numeric mt-0.5 text-[10px] font-bold ${
                    isSelected ? "text-[#0E1117]/80" : "text-[#C8FF00]"
                  }`}
                >
                  {plan.savings ? plan.savings : plan.priceLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* 3 Interactive Selectable Plan Cards (Monthly -> Quarterly -> Yearly) */}
        <div role="radiogroup" aria-label="اختر الباقة" className="space-y-3">
          {PRO_PLANS.map((plan) => {
            const isSelected = selectedPlanId === plan.id;
            const isBestValue = Boolean(plan.featured);

            return (
              <button
                key={plan.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => setSelectedPlanId(plan.id)}
                className={`relative block w-full cursor-pointer overflow-hidden rounded-2xl bg-[#161B22] p-4 text-right transition-all sm:p-5 ${
                  isSelected
                    ? "border-2 border-[#C8FF00] shadow-[0_0_30px_rgba(200,255,0,0.16)]"
                    : "border border-white/10 opacity-85 hover:border-white/25 hover:opacity-100"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        isSelected
                          ? "border-[#C8FF00] bg-[#C8FF00] text-[#0E1117]"
                          : "border-white/25 bg-[#0E1117]"
                      }`}
                    >
                      {isSelected && <CheckCircle2 className="h-3.5 w-3.5" />}
                    </span>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-heading text-base font-extrabold text-white sm:text-lg">
                          {plan.nameAr}
                        </h3>

                        {plan.badge && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                              isBestValue
                                ? "bg-[#C8FF00] text-[#0E1117]"
                                : "border border-[#C8FF00]/40 bg-[#C8FF00]/15 text-[#C8FF00]"
                            }`}
                          >
                            {isBestValue && <Sparkles className="h-2.5 w-2.5" />}
                            <span>{plan.badge}</span>
                          </span>
                        )}
                      </div>

                      <p className="font-numeric text-xs font-medium text-[#9CA3AF]">
                        {plan.monthlyEquivalentAr}
                        {isSelected && (
                          <span className="text-[#C8FF00]">
                            {" "}
                            • {plan.dailyCostAr}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-left" dir="ltr">
                    <span
                      className={`font-numeric text-xl font-extrabold sm:text-2xl ${
                        isSelected ? "text-[#C8FF00]" : "text-white"
                      }`}
                    >
                      {plan.priceLabel}
                    </span>
                    <p className="text-[11px] font-medium text-[#9CA3AF]">
                      {plan.id === "yearly"
                        ? "/ سنة"
                        : plan.id === "quarterly"
                          ? "/ 3 أشهر"
                          : "/ شهر"}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Plan Subscribe CTA */}
        <div className="pt-1">
          {userId ? (
            <a
              href={selectedCheckoutHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-5 py-3.5 text-sm font-extrabold text-[#0E1117] shadow-[0_6px_24px_rgba(200,255,0,0.22)] transition-transform active:scale-[0.98]"
            >
              <span>
                اشترك الآن — {selectedPlan.nameAr} ({selectedPlan.priceLabel})
              </span>
              <ArrowLeft className="h-4 w-4" />
            </a>
          ) : (
            <Link
              href={selectedCheckoutHref}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-5 py-3.5 text-sm font-extrabold text-[#0E1117] shadow-[0_6px_24px_rgba(200,255,0,0.22)] transition-transform active:scale-[0.98]"
            >
              <span>
                سجّل للمتابعة — {selectedPlan.nameAr} ({selectedPlan.priceLabel})
              </span>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>

      {/* Security / Auto-activation Footer + Refresh Subscription Status */}
      <div className="space-y-3 rounded-2xl border border-white/10 bg-[#161B22]/70 p-4 text-center">
        <p className="flex items-center justify-center gap-1.5 text-xs text-[#9CA3AF]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#C8FF00]" />
          <span>تفعيل تلقائي فوري بعد الدفع • يمكنك إلغاء التجديد في أي وقت</span>
        </p>

        {statusNote && (
          <div
            className={`rounded-xl px-3 py-2 text-xs font-semibold ${
              statusNote.type === "success"
                ? "border border-[#C8FF00]/40 bg-[#C8FF00]/15 text-[#C8FF00]"
                : statusNote.type === "error"
                  ? "border border-red-500/30 bg-red-500/10 text-red-200"
                  : "border border-white/15 bg-[#0E1117] text-white"
            }`}
          >
            {statusNote.text}
          </div>
        )}

        <button
          type="button"
          disabled={refreshing}
          onClick={() => void handleRefreshSubscription()}
          className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0E1117] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:border-[#C8FF00]/50 hover:text-[#C8FF00] disabled:opacity-60"
        >
          {refreshing ? (
            <Loader2 className="h-4 w-4 animate-spin text-[#C8FF00]" />
          ) : (
            <RefreshCw className="h-4 w-4 text-[#C8FF00]" />
          )}
          <span>تحديث حالة الاشتراك</span>
        </button>
      </div>
    </div>
  );
}
