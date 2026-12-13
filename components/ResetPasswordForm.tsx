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
} from "lucide-react";
import { translateAuthError } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (cancelled) return;
        if (
          session &&
          (event === "PASSWORD_RECOVERY" ||
            event === "SIGNED_IN" ||
            event === "INITIAL_SESSION")
        ) {
          setHasSession(true);
          setCheckingSession(false);
          setErrorMsg(null);
        }
      }
    );

    async function verifyRecoveryLink() {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const urlError =
          searchParams.get("error_description") ?? searchParams.get("error");
        if (urlError) {
          if (!cancelled) {
            setErrorMsg(translateAuthError(urlError));
            setCheckingSession(false);
          }
          return;
        }

        const code = searchParams.get("code");
        if (code) {
          const { data: existing } = await supabase.auth.getSession();
          if (!existing.session) {
            const { error: exchangeErr } =
              await supabase.auth.exchangeCodeForSession(code);
            if (exchangeErr && !cancelled) {
              setErrorMsg(translateAuthError(exchangeErr.message));
              setCheckingSession(false);
              return;
            }
          }
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!cancelled) {
          setHasSession(Boolean(session));
          setCheckingSession(false);
          if (!session) {
            setErrorMsg(
              "رابط إعادة التعيين غير صالح أو منتهي الصلاحية. اطلب رابطاً جديداً من صفحة تسجيل الدخول."
            );
          }
        }
      } catch {
        if (!cancelled) {
          setCheckingSession(false);
          setErrorMsg("تعذّر التحقق من رابط استعادة كلمة المرور.");
        }
      }
    }

    void verifyRecoveryLink();

    return () => {
      cancelled = true;
      authListener.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (password.length < 6) {
      setErrorMsg("يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg("كلمتا المرور غير متطابقتين.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        setErrorMsg(translateAuthError(error.message));
        setSubmitting(false);
        return;
      }

      setSuccessMsg("تم تحديث كلمة المرور بنجاح! جاري نقلك إلى لوحة التمرين...");
      setSubmitting(false);

      setTimeout(() => {
        router.replace("/dashboard");
        router.refresh();
      }, 900);
    } catch {
      setErrorMsg("تعذّر تحديث كلمة المرور. يرجى المحاولة مرة أخرى.");
      setSubmitting(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-[40dvh] flex-col items-center justify-center rounded-3xl border border-white/10 bg-[#1A1F29] p-8 text-center">
        <Loader2 className="mb-3 h-8 w-8 animate-spin text-[#C8FF00]" />
        <p className="text-sm text-[#9CA3AF]">
          جاري التحقق من رابط استعادة كلمة المرور...
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 sm:p-6">
      <div className="mb-5 space-y-1.5">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0E1117] px-3 py-1 text-xs font-semibold text-[#C8FF00]">
          <KeyRound className="h-3.5 w-3.5" />
          <span>استعادة الحساب</span>
        </div>
        <h1 className="font-heading text-xl font-extrabold text-white">
          تعيين كلمة مرور جديدة
        </h1>
        <p className="text-xs text-[#9CA3AF]">
          أدخل كلمة مرور قوية لحسابك في HomeGym ثم أكّدها للمتابعة.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-2xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs leading-relaxed text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 p-3.5 text-xs leading-relaxed text-white"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#C8FF00]" />
          <span>{successMsg}</span>
        </div>
      )}

      {hasSession ? (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="new-password"
              className="block text-xs font-medium text-white"
            >
              كلمة المرور الجديدة
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
              <input
                id="new-password"
                type={showPassword ? "text" : "password"}
                dir="ltr"
                autoComplete="new-password"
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

          <div className="space-y-1.5">
            <label
              htmlFor="confirm-password"
              className="block text-xs font-medium text-white"
            >
              تأكيد كلمة المرور الجديدة
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
              <input
                id="confirm-password"
                type={showPassword ? "text" : "password"}
                dir="ltr"
                autoComplete="new-password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="min-h-[50px] w-full rounded-2xl border border-white/15 bg-[#0E1117] pr-10 pl-4 text-left text-sm text-white placeholder-[#9CA3AF]/50 focus:border-[#C8FF00] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || Boolean(successMsg)}
            className="flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3 text-base font-bold text-[#0E1117] transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
            <span>حفظ كلمة المرور والدخول</span>
          </button>
        </form>
      ) : (
        <Link
          href="/auth?mode=signin"
          className="flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#C8FF00] px-5 text-sm font-bold text-[#0E1117]"
        >
          العودة إلى تسجيل الدخول
        </Link>
      )}
    </div>
  );
}
