"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Crown,
  Loader2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  getProPlanById,
  PRO_PLANS,
  PRO_UNIFIED_BENEFITS,
  type ProPlanId,
} from "@/lib/subscriptions";

declare global {
  interface Window {
    SP_PUBLIC_KEY?: string;
    SP_FORM_ID?: string;
    SP_SELECT_RADIO_NAME?: string;
    LOCAL_METHODS_BOX_STATUS?: boolean;
    LOCAL_METHODS_PARENT_ID?: string;
    CARD_BOX_STATUS?: boolean;
    CARD_BOX_PARENT_ID?: string;
    SP_FORM_AUTO_SUBMIT_WHEN_GET_CODE?: boolean;
    SP_SUCCESSFUL_PAYMENT?: (spaceremitCode: string) => void;
    SP_FAILD_PAYMENT?: () => void;
    SP_RECIVED_MESSAGE?: (message: string) => void;
    SP_NEED_AUTH?: (targetAuthLink: string) => void;
  }
}

const SPACEREMIT_SCRIPT_SRC =
  "https://spaceremit.com/api/v2/js_script/spaceremit.js";

export interface SpaceremitCheckoutProps {
  userId?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  initialPlanId?: ProPlanId;
  showBenefits?: boolean;
  onSuccess?: () => void;
}

export function SpaceremitCheckout({
  userId = null,
  userEmail = null,
  userName = null,
  initialPlanId = "quarterly",
  showBenefits = true,
  onSuccess,
}: SpaceremitCheckoutProps) {
  const router = useRouter();
  const publicKey = (process.env.NEXT_PUBLIC_SPACEREMIT_PUBLIC_KEY ?? "").trim();

  const [selectedPlan, setSelectedPlan] = useState<ProPlanId>(initialPlanId);
  const [payMethod, setPayMethod] = useState<"local-methods-pay" | "card-pay">(
    "card-pay"
  );
  const [scriptLoaded, setScriptLoaded] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [gatewayMessage, setGatewayMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [activatedMessage, setActivatedMessage] = useState<string | null>(null);

  const selectedPlanRef = useRef<ProPlanId>(selectedPlan);
  const verifyingRef = useRef(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    selectedPlanRef.current = selectedPlan;
  }, [selectedPlan]);

  const activePlan = getProPlanById(selectedPlan) ?? PRO_PLANS[1];

  const verifyPaymentWithServer = useCallback(
    async (paymentCode: string) => {
      const cleanCode = paymentCode.trim();
      if (!cleanCode || verifyingRef.current) return;

      verifyingRef.current = true;
      setVerifying(true);
      setErrorMsg(null);
      setGatewayMessage(null);

      try {
        const res = await fetch("/api/spaceremit/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            payment_id: cleanCode,
            plan_id: selectedPlanRef.current,
          }),
        });

        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          pro_expires_at?: string;
        };

        if (!res.ok || !data.ok) {
          setErrorMsg(
            data.error || "تعذّر تأكيد عملية الدفع. يرجى المحاولة مرة أخرى."
          );
          return;
        }

        setActivatedMessage(
          "تم تفعيل اشتراك HomeGym PRO بنجاح! جاري تحديث حسابك..."
        );
        if (onSuccess) {
          onSuccess();
        } else {
          router.refresh();
          setTimeout(() => {
            router.push("/dashboard");
          }, 1200);
        }
      } catch {
        setErrorMsg("تعذّر الاتصال بالخادم للتحقق من الدفع.");
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [onSuccess, router]
  );

  useEffect(() => {
    if (!userId || !publicKey) return;

    window.SP_PUBLIC_KEY = publicKey;
    window.SP_FORM_ID = "#spaceremit-form";
    window.SP_SELECT_RADIO_NAME = "sp-pay-type-radio";
    window.LOCAL_METHODS_BOX_STATUS = true;
    window.LOCAL_METHODS_PARENT_ID = "#spaceremit-local-methods-pay";
    window.CARD_BOX_STATUS = true;
    window.CARD_BOX_PARENT_ID = "#spaceremit-card-pay";
    window.SP_FORM_AUTO_SUBMIT_WHEN_GET_CODE = false;

    window.SP_SUCCESSFUL_PAYMENT = (spaceremitCode: string) => {
      void verifyPaymentWithServer(spaceremitCode);
    };

    window.SP_FAILD_PAYMENT = () => {
      setVerifying(false);
      verifyingRef.current = false;
      setErrorMsg("فشلت عملية الدفع. يرجى التحقق من البيانات والمحاولة مجدداً.");
    };

    window.SP_RECIVED_MESSAGE = (message: string) => {
      if (typeof message === "string" && message.trim()) {
        setGatewayMessage(message.trim());
      }
    };

    window.SP_NEED_AUTH = (targetAuthLink: string) => {
      if (typeof targetAuthLink === "string" && targetAuthLink.trim()) {
        setAuthUrl(targetAuthLink.trim());
        window.open(targetAuthLink.trim(), "_blank", "noopener,noreferrer");
      }
    };

    const existingScripts = document.querySelectorAll(
      'script[data-spaceremit-v2="true"]'
    );
    existingScripts.forEach((node) => node.remove());

    const localBox = document.getElementById("spaceremit-local-methods-pay");
    if (localBox) localBox.innerHTML = "";
    const cardBox = document.getElementById("spaceremit-card-pay");
    if (cardBox) cardBox.innerHTML = "";

    const script = document.createElement("script");
    script.src = SPACEREMIT_SCRIPT_SRC;
    script.async = true;
    script.dataset.spaceremitV2 = "true";
    script.onload = () => {
      setScriptLoaded(true);
      setScriptError(null);
    };
    script.onerror = () => {
      setScriptLoaded(false);
      setScriptError("تعذّر تحميل نموذج الدفع من SpaceRemit حالياً.");
    };
    document.body.appendChild(script);

    return () => {
      script.remove();
    };
  }, [publicKey, userId, verifyPaymentWithServer]);

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const formData = new FormData(e.currentTarget);
    const code = formData.get("SP_payment_code");
    if (typeof code === "string" && code.trim()) {
      e.preventDefault();
      void verifyPaymentWithServer(code);
    }
  };

  return (
    <div className="space-y-5">
      {/* 3 PRO Plan Cards (Unified Features, Duration Differs) */}
      <div className="space-y-3">
        {PRO_PLANS.map((plan) => {
          const isSelected = selectedPlan === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => {
                setSelectedPlan(plan.id);
                setErrorMsg(null);
                setGatewayMessage(null);
              }}
              aria-pressed={isSelected}
              className={`relative flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border p-4 text-right transition-all ${
                isSelected
                  ? "border-[#C8FF00] bg-[#1A1F29] shadow-[0_0_0_1px_rgba(200,255,0,0.45)]"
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
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-heading text-base font-bold text-white sm:text-lg">
                    {plan.nameAr}
                  </span>
                  {plan.savings && (
                    <span className="rounded-lg bg-[#C8FF00]/15 px-2 py-0.5 text-[11px] font-semibold text-[#C8FF00]">
                      {plan.savings}
                    </span>
                  )}
                </div>
                <p className="font-numeric text-xs font-medium text-[#9CA3AF]">
                  {plan.periodAr} • يعادل {plan.dailyCostAr}
                </p>
              </div>

              <div className="shrink-0 text-left" dir="ltr">
                <p className="font-numeric text-xl font-extrabold text-[#C8FF00]">
                  {plan.priceLabel}
                </p>
                <p className="text-[11px] text-[#9CA3AF]">USD</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Unified PRO Benefits */}
      {showBenefits && (
        <section className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4 sm:p-5">
          <h2 className="font-heading mb-3 flex items-center gap-2 text-sm font-bold text-white sm:text-base">
            <Crown className="h-4 w-4 text-[#C8FF00]" />
            <span>جميع الباقات تمنحك كامل مميزات HomeGym PRO</span>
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

      {/* Checkout Section */}
      {!userId ? (
        <div className="space-y-3 rounded-2xl border border-[#C8FF00]/30 bg-[#1A1F29] p-5 text-center">
          <p className="text-xs leading-relaxed text-[#9CA3AF]">
            سجّل دخولك أو أنشئ حسابك أولاً لإتمام الدفع وتفعيل باقة{" "}
            <strong className="text-white">{activePlan.nameAr}</strong> (
            {activePlan.priceLabel}) مباشرة على حسابك.
          </p>
          <Link
            href={`/auth?mode=signup&redirect=${encodeURIComponent("/pricing")}`}
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3 text-sm font-bold text-[#0E1117] shadow-[0_8px_28px_rgba(200,255,0,0.2)]"
          >
            <span>تسجيل الدخول / إنشاء حساب للمتابعة</span>
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </div>
      ) : !publicKey ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-200">
          <p className="font-bold">بوابة الدفع SpaceRemit قيد التهيئة</p>
          <p className="mt-1 text-amber-100/90">
            يرجى إضافة المتغير{" "}
            <code dir="ltr" className="rounded bg-black/30 px-1.5 py-0.5">
              NEXT_PUBLIC_SPACEREMIT_PUBLIC_KEY
            </code>{" "}
            في إعدادات البيئة لتفعيل نموذج الدفع المباشر.
          </p>
        </div>
      ) : (
        <form
          id="spaceremit-form"
          ref={formRef}
          method="POST"
          onSubmit={handleFormSubmit}
          className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-4 sm:p-5"
        >
          {/* Required SpaceRemit v2 Fields */}
          <input
            type="hidden"
            name="amount"
            value={activePlan.priceUsd.toFixed(2)}
          />
          <input type="hidden" name="currency" value="USD" />
          <input
            type="hidden"
            name="fullname"
            value={userName?.trim() || "HomeGym Member"}
          />
          <input
            type="hidden"
            name="email"
            value={userEmail?.trim() || "member@homegym.app"}
          />
          <input
            type="hidden"
            name="notes"
            value={`hg:${userId}:${activePlan.id}`}
          />

          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#C8FF00]" />
              <span className="font-heading text-sm font-bold text-white">
                الدفع الآمن عبر SpaceRemit
              </span>
            </div>
            <span className="font-numeric text-sm font-extrabold text-[#C8FF00]" dir="ltr">
              {activePlan.priceLabel} USD
            </span>
          </div>

          {/* Payment Method Radio Selection */}
          <div className="space-y-2.5">
            <div
              className={`rounded-2xl border p-3 transition-colors ${
                payMethod === "card-pay"
                  ? "border-[#C8FF00]/60 bg-[#0E1117]"
                  : "border-white/10 bg-[#0E1117]/60"
              }`}
            >
              <label
                htmlFor="sp_card_radio"
                className="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-white"
              >
                <input
                  id="sp_card_radio"
                  type="radio"
                  name="sp-pay-type-radio"
                  value="card-pay"
                  checked={payMethod === "card-pay"}
                  onChange={() => setPayMethod("card-pay")}
                  className="accent-[#C8FF00]"
                />
                <CreditCard className="h-4 w-4 text-[#C8FF00]" />
                <span>البطاقة البنكية (Visa / Mastercard)</span>
              </label>
              <div
                id="spaceremit-card-pay"
                className="mt-3 empty:hidden"
                dir="ltr"
              />
            </div>

            <div
              className={`rounded-2xl border p-3 transition-colors ${
                payMethod === "local-methods-pay"
                  ? "border-[#C8FF00]/60 bg-[#0E1117]"
                  : "border-white/10 bg-[#0E1117]/60"
              }`}
            >
              <label
                htmlFor="sp_local_methods_radio"
                className="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-white"
              >
                <input
                  id="sp_local_methods_radio"
                  type="radio"
                  name="sp-pay-type-radio"
                  value="local-methods-pay"
                  checked={payMethod === "local-methods-pay"}
                  onChange={() => setPayMethod("local-methods-pay")}
                  className="accent-[#C8FF00]"
                />
                <Wallet className="h-4 w-4 text-[#C8FF00]" />
                <span>وسائل الدفع المحلية والمحافظ الرقمية</span>
              </label>
              <div
                id="spaceremit-local-methods-pay"
                className="mt-3 empty:hidden"
                dir="ltr"
              />
            </div>
          </div>

          {!scriptLoaded && !scriptError && (
            <div className="flex items-center justify-center gap-2 py-2 text-xs text-[#9CA3AF]">
              <Loader2 className="h-4 w-4 animate-spin text-[#C8FF00]" />
              <span>جاري تحميل خيارات الدفع...</span>
            </div>
          )}

          {scriptError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{scriptError}</span>
            </div>
          )}

          {gatewayMessage && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
              {gatewayMessage}
            </div>
          )}

          {authUrl && (
            <div className="rounded-xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 px-3 py-2 text-xs text-white">
              يتطلب البنك إتمام التحقق الإضافي:{" "}
              <a
                href={authUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-[#C8FF00] underline"
              >
                اضغط هنا لإكمال المصادقة
              </a>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activatedMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/15 px-3 py-2.5 text-xs font-bold text-[#C8FF00]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{activatedMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={verifying || Boolean(activatedMessage)}
            className="flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3 text-sm font-bold text-[#0E1117] shadow-[0_8px_28px_rgba(200,255,0,0.22)] transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {verifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>جاري التحقق وتفعيل الاشتراك...</span>
              </>
            ) : (
              <>
                <Crown className="h-4 w-4" />
                <span>
                  اشترك الآن في {activePlan.nameAr} ({activePlan.priceLabel})
                </span>
              </>
            )}
          </button>
        </form>
      )}
    </div>
  );
}
