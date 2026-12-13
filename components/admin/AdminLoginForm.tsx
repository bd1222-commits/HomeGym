"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Shield,
} from "lucide-react";
import { translateAuthError } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

interface AdminLoginFormProps {
  isSupabaseConfigured: boolean;
}

export function AdminLoginForm({ isSupabaseConfigured }: AdminLoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isSupabaseConfigured) {
      setErrorMsg("إعدادات Supabase غير مكتملة في ملف البيئة (.env.local).");
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMsg("يرجى إدخال بريد إلكتروني صحيح.");
      return;
    }

    if (!password) {
      setErrorMsg("يرجى إدخال كلمة المرور.");
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error || !data.user) {
        setErrorMsg(translateAuthError(error?.message));
        setSubmitting(false);
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("is_admin")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profileError || profile?.is_admin !== true) {
        await supabase.auth.signOut();
        setErrorMsg("عذراً، هذا الحساب لا يملك صلاحية الدخول للوحة الإدارة.");
        setSubmitting(false);
        return;
      }

      router.replace("/admin");
      router.refresh();
    } catch {
      setErrorMsg("تعذّر الاتصال بالخادم. يرجى المحاولة مرة أخرى.");
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-3xl border border-white/10 bg-[#1A1F29] p-6 shadow-[0_16px_44px_rgba(0,0,0,0.45)]">
      <div className="mb-6 space-y-2 text-center">
        <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-[#0E1117] px-3.5 py-1 text-xs font-bold text-[#C8FF00]">
          <Shield className="h-3.5 w-3.5" />
          <span>HomeGym Admin</span>
        </div>
        <h1 className="font-heading text-2xl font-extrabold text-white">
          تسجيل دخول الإدارة
        </h1>
        <p className="text-xs text-[#9CA3AF]">
          بوابة مخصصة لمشرفي HomeGym لإدارة الجلسات والمستخدمين والدردشة.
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

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="admin-email"
            className="block text-xs font-medium text-white"
          >
            البريد الإلكتروني للإدارة
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              id="admin-email"
              type="email"
              dir="ltr"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@homegym.app"
              className="min-h-[50px] w-full rounded-2xl border border-white/15 bg-[#0E1117] pr-10 pl-4 text-left text-sm text-white placeholder-[#9CA3AF]/50 focus:border-[#C8FF00] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="admin-password"
            className="block text-xs font-medium text-white"
          >
            كلمة المرور
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              id="admin-password"
              type={showPassword ? "text" : "password"}
              dir="ltr"
              autoComplete="current-password"
              required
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
          disabled={submitting}
          className="flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3 text-base font-bold text-[#0E1117] transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
          <span>دخول لوحة التحكم</span>
        </button>
      </form>
    </div>
  );
}
