"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Sparkles,
} from "lucide-react";
import { trackAnalyticsEvent } from "@/lib/analytics";
import { translateAuthError } from "@/lib/auth-errors";
import {
  readOnboardingFromStorage,
  TRACK_SHORT_LABELS,
} from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { syncPendingOnboardingToProfile } from "@/lib/sync-onboarding";
import { useSavedOnboarding } from "@/lib/use-saved-onboarding";

interface AuthFormProps {
  initialMode: "signin" | "signup";
  explicitMode: boolean;
  isOAuthCallback: boolean;
  initialError?: string | null;
  isSupabaseConfigured: boolean;
}

export function AuthForm({
  initialMode,
  explicitMode,
  isOAuthCallback,
  initialError = null,
  isSupabaseConfigured,
}: AuthFormProps) {
  const router = useRouter();

  const [selectedMode, setSelectedMode] = useState<"signin" | "signup" | null>(
    null
  );
  const savedQuiz = useSavedOnboarding();
  const mode: "signin" | "signup" =
    selectedMode ?? (explicitMode ? initialMode : savedQuiz ? "signup" : initialMode);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [showForgotForm, setShowForgotForm] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetSending, setResetSending] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [syncingOAuth, setSyncingOAuth] = useState(isOAuthCallback);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOAuthCallback || !isSupabaseConfigured) return;

    let cancelled = false;

    async function completeOAuthSync() {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (cancelled) return;

        if (!user) {
          setSyncingOAuth(false);
          setErrorMessage("لم تكتمل جلسة تسجيل الدخول عبر Google. حاول مرة أخرى.");
          return;
        }

        const synced = await syncPendingOnboardingToProfile(supabase, user.id);

        if (cancelled) return;
        if (!synced) {
          const { data: prof } = await supabase
            .from("profiles")
            .select("onboarding_completed")
            .eq("id", user.id)
            .maybeSingle();
          if (prof && prof.onboarding_completed === false) {
            router.replace("/onboarding");
            router.refresh();
            return;
          }
        }
        router.replace("/dashboard");
        router.refresh();
      } catch {
        if (!cancelled) {
          setSyncingOAuth(false);
          setErrorMessage("حدث خطأ أثناء حفظ بيانات خطتك. يرجى المحاولة مجدداً.");
        }
      }
    }

    completeOAuthSync();

    return () => {
      cancelled = true;
    };
  }, [isOAuthCallback, isSupabaseConfigured, router]);

  if (syncingOAuth) {
    return (
      <div className="flex min-h-[55dvh] flex-col items-center justify-center rounded-3xl border border-white/10 bg-[#1A1F29] p-8 text-center">
        <Loader2 className="mb-4 h-10 w-10 animate-spin text-[#C8FF00]" />
        <h1 className="font-heading text-xl font-bold text-white">
          جاري تفعيل حسابك في HomeGym...
        </h1>
        <p className="mt-2 text-sm text-[#9CA3AF]">
          نربط خطتك الشخصية بملفك الآن لتنتقل إلى لوحة التمرين.
        </p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!isSupabaseConfigured) {
      setErrorMessage(
        "إعدادات Supabase غير مضافة بعد في ملف البيئة (.env.local)."
      );
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMessage("يرجى إدخال بريد إلكتروني صحيح.");
      return;
    }

    if (password.length < 6) {
      setErrorMessage("يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.");
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const pendingQuiz = readOnboardingFromStorage();

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: pendingQuiz?.display_name
              ? { display_name: pendingQuiz.display_name }
              : undefined,
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });

        if (error) {
          setErrorMessage(translateAuthError(error.message));
          setSubmitting(false);
          return;
        }

        if (data.session && data.user) {
          trackAnalyticsEvent("account_created", { method: "email" });
          const synced = await syncPendingOnboardingToProfile(
            supabase,
            data.user.id
          );
          router.replace(synced ? "/dashboard" : "/onboarding");
          router.refresh();
          return;
        }

        setSuccessMessage(
          "تم إنشاء حسابك بنجاح! تفقد بريدك الإلكتروني لتأكيد الحساب ثم سجّل الدخول، وستُحفظ خطتك تلقائياً."
        );
        setSubmitting(false);
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        setErrorMessage(translateAuthError(error.message));
        setSubmitting(false);
        return;
      }

      if (data.user) {
        await syncPendingOnboardingToProfile(supabase, data.user.id);
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      setErrorMessage("تعذّر الاتصال بالخادم. يرجى المحاولة مرة أخرى.");
      setSubmitting(false);
    }
  };

  const handleGoogleAuth = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    const env = getSupabaseEnv();
    if (!isSupabaseConfigured || !env) {
      setErrorMessage(
        "إعدادات Supabase غير مضافة بعد في ملف البيئة (.env.local)."
      );
      return;
    }

    setOauthLoading(true);
    try {
      // Pre-check whether Google provider is enabled in Supabase Auth settings so
      // users are never redirected to a raw JSON 400 error page when unconfigured.
      try {
        const settingsRes = await fetch(`${env.url}/auth/v1/settings`, {
          headers: { apikey: env.anonKey },
        });
        if (settingsRes.ok) {
          const settings = (await settingsRes.json()) as {
            external?: { google?: boolean };
          };
          if (settings.external?.google === false) {
            setErrorMessage(translateAuthError("Unsupported provider"));
            setOauthLoading(false);
            return;
          }
        }
      } catch {
        // Proceed to signInWithOAuth if precheck cannot reach settings
      }

      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        setErrorMessage(translateAuthError(error.message));
        setOauthLoading(false);
      }
    } catch {
      setErrorMessage("تعذّر بدء تسجيل الدخول عبر Google.");
      setOauthLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    setResetMessage(null);

    if (!isSupabaseConfigured) {
      setResetError("إعدادات Supabase غير مكتملة في ملف البيئة (.env.local).");
      return;
    }

    const targetEmail = (resetEmail || email).trim();
    if (!targetEmail || !targetEmail.includes("@")) {
      setResetError("يرجى إدخال بريد إلكتروني صحيح لاستلام رابط الاستعادة.");
      return;
    }

    setResetSending(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: `${window.location.origin}/auth/reset-password`,
      });

      if (error) {
        setResetError(translateAuthError(error.message));
        setResetSending(false);
        return;
      }

      setResetMessage(
        "تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني. تفقد صندوق الوارد أو الرسائل غير المرغوب فيها."
      );
      setResetSending(false);
    } catch {
      setResetError("تعذّر إرسال رابط استعادة كلمة المرور. حاول مرة أخرى.");
      setResetSending(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Saved Quiz Context Banner */}
      {savedQuiz && (
        <div className="flex items-center gap-3 rounded-2xl border border-[#C8FF00]/30 bg-[#1A1F29] px-4 py-3 text-xs sm:text-sm">
          <Sparkles className="h-5 w-5 shrink-0 text-[#C8FF00]" />
          <p className="text-white">
            سجّل الآن لحفظ خطة{" "}
            <span className="font-bold text-[#C8FF00]">
              {TRACK_SHORT_LABELS[savedQuiz.track]}
            </span>
            {savedQuiz.display_name ? (
              <>
                {" "}
                باسم <span className="font-bold">{savedQuiz.display_name}</span>
              </>
            ) : null}
            .
          </p>
        </div>
      )}

      {!isSupabaseConfigured && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold">تنبيه الإعداد المحلي:</p>
            <p className="mt-0.5 text-amber-200/90">
              لتفعيل تسجيل الدخول والربط مع قاعدة البيانات، أضف{" "}
              <code dir="ltr" className="rounded bg-black/30 px-1">
                NEXT_PUBLIC_SUPABASE_URL
              </code>{" "}
              و{" "}
              <code dir="ltr" className="rounded bg-black/30 px-1">
                NEXT_PUBLIC_SUPABASE_ANON_KEY
              </code>{" "}
              في ملف <code dir="ltr">.env.local</code>.
            </p>
          </div>
        </div>
      )}

      {/* Main Card */}
      <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 sm:p-6">
        {/* Tabs */}
        <div
          className="mb-6 grid grid-cols-2 gap-1.5 rounded-2xl bg-[#0E1117] p-1.5"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            onClick={() => {
              setSelectedMode("signup");
              setShowForgotForm(false);
              setErrorMessage(null);
              setSuccessMessage(null);
            }}
            className={`min-h-[44px] cursor-pointer rounded-xl text-sm font-semibold transition-all ${
              mode === "signup"
                ? "bg-[#C8FF00] text-[#0E1117]"
                : "text-[#9CA3AF] hover:text-white"
            }`}
          >
            إنشاء حساب
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signin"}
            onClick={() => {
              setSelectedMode("signin");
              setErrorMessage(null);
              setSuccessMessage(null);
            }}
            className={`min-h-[44px] cursor-pointer rounded-xl text-sm font-semibold transition-all ${
              mode === "signin"
                ? "bg-[#C8FF00] text-[#0E1117]"
                : "text-[#9CA3AF] hover:text-white"
            }`}
          >
            تسجيل الدخول
          </button>
        </div>

        <div className="mb-5 space-y-1">
          <h1 className="font-heading text-xl font-bold text-white">
            {mode === "signup" ? "أنشئ حسابك المجاني" : "مرحباً بعودتك"}
          </h1>
          <p className="text-xs text-[#9CA3AF]">
            {mode === "signup"
              ? "احفظ تقدمك، نقاطك، وسلسلتك اليومية في HomeGym."
              : "أدخل بياناتك لمتابعة تمرينك اليومي."}
          </p>
        </div>

        {/* Google OAuth Button */}
        <button
          type="button"
          onClick={handleGoogleAuth}
          disabled={oauthLoading || submitting}
          className="flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-3 rounded-2xl border border-white/15 bg-[#0E1117] px-4 py-3 text-sm font-semibold text-white transition-colors hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {oauthLoading ? (
            <Loader2 className="h-5 w-5 animate-spin text-[#C8FF00]" />
          ) : (
            <GoogleIcon />
          )}
          <span>المتابعة بحساب Google</span>
        </button>

        {/* Divider */}
        <div className="my-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-white/10" />
          <span className="text-xs text-[#9CA3AF]">أو عبر البريد الإلكتروني</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>

        {/* Error / Success Messages */}
        {errorMessage && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-2xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs leading-relaxed text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 p-3.5 text-xs leading-relaxed text-white"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#C8FF00]" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Email + Password Form */}
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="auth-email"
              className="block text-xs font-medium text-[#FFFFFF]"
            >
              البريد الإلكتروني
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
              <input
                id="auth-email"
                type="email"
                dir="ltr"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="min-h-[50px] w-full rounded-2xl border border-white/15 bg-[#0E1117] pr-10 pl-4 text-left text-sm text-white placeholder-[#9CA3AF]/50 focus:border-[#C8FF00] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-[#FFFFFF]"
              >
                كلمة المرور
              </label>
              {mode === "signin" && (
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotForm((prev) => !prev);
                    setResetEmail((prev) => prev || email);
                    setResetError(null);
                    setResetMessage(null);
                  }}
                  className="cursor-pointer text-xs font-medium text-[#C8FF00] underline-offset-4 hover:underline"
                >
                  نسيت كلمة السر؟
                </button>
              )}
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                dir="ltr"
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="min-h-[50px] w-full rounded-2xl border border-white/15 bg-[#0E1117] pr-10 pl-11 text-left text-sm text-white placeholder-[#9CA3AF]/50 focus:border-[#C8FF00] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"
                }
                className="absolute top-1/2 left-3 -translate-y-1/2 cursor-pointer p-1 text-[#9CA3AF] hover:text-white"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || oauthLoading}
            className="flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3 text-base font-semibold text-[#0E1117] transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
            <span>
              {mode === "signup" ? "إنشاء الحساب والبدء" : "تسجيل الدخول"}
            </span>
          </button>
        </form>

        {/* Inline Forgot Password Panel */}
        {mode === "signin" && showForgotForm && (
          <form
            onSubmit={handleForgotPassword}
            className="mt-4 space-y-3 rounded-2xl border border-white/10 bg-[#0E1117] p-4"
            noValidate
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <KeyRound className="h-4 w-4 text-[#C8FF00]" />
              <span>إعادة تعيين كلمة المرور</span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#9CA3AF]">
              أدخل بريدك الإلكتروني وسنرسل لك رابطاً آمناً لاختيار كلمة مرور
              جديدة.
            </p>

            <input
              type="email"
              dir="ltr"
              required
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="name@example.com"
              className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#1A1F29] px-3 text-left text-xs text-white placeholder-[#9CA3AF]/50 focus:border-[#C8FF00] focus:outline-none"
            />

            {resetError && (
              <p className="text-[11px] text-red-400">{resetError}</p>
            )}

            {resetMessage && (
              <p className="text-[11px] leading-relaxed text-[#C8FF00]">
                {resetMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={resetSending}
              className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/15 px-4 text-xs font-bold text-[#C8FF00] transition-colors hover:bg-[#C8FF00] hover:text-[#0E1117] disabled:opacity-60"
            >
              {resetSending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>إرسال رابط استعادة كلمة السر</span>
            </button>
          </form>
        )}
      </div>

      {!savedQuiz && (
        <p className="text-center text-xs text-[#9CA3AF]">
          لم تصمّم خطتك بعد؟{" "}
          <Link
            href="/onboarding"
            className="font-semibold text-[#C8FF00] underline-offset-4 hover:underline"
          >
            ابدأ اختبار الـ 60 ثانية
          </Link>
        </p>
      )}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.92h5.45c-.24 1.26-.96 2.33-2.05 3.04l3.31 2.57c1.93-1.78 3.04-4.4 3.04-7.51 0-.72-.06-1.42-.19-2.09H12z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.76 0 5.07-.91 6.76-2.46l-3.31-2.57c-.91.61-2.08.98-3.45.98-2.65 0-4.9-1.79-5.71-4.2H2.87v2.64C4.55 19.72 8 22 12 22z"
      />
      <path
        fill="#4A90E2"
        d="M6.29 13.75A5.99 5.99 0 0 1 5.97 12c0-.61.11-1.2.32-1.75V7.61H2.87A9.98 9.98 0 0 0 2 12c0 1.61.39 3.13 1.07 4.39l3.22-2.64z"
      />
      <path
        fill="#FBBC05"
        d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.76 2 12 2 8 2 4.55 4.28 2.87 7.61l3.42 2.64c.81-2.41 3.06-4.2 5.71-4.2z"
      />
    </svg>
  );
}
