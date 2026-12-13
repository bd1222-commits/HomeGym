import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AuthForm } from "@/components/AuthForm";
import { BrandLogo } from "@/components/BrandLogo";
import { translateAuthError } from "@/lib/auth-errors";
import { getSupabaseEnv } from "@/lib/supabase/env";

export const metadata: Metadata = {
  title: "تسجيل الدخول أو إنشاء حساب",
  description: "ادخل إلى حسابك في HomeGym لحفظ خطتك والبدء بالتمارين المنزلية.",
};

const ERROR_MESSAGES: Record<string, string> = {
  oauth_failed: "تعذّر تسجيل الدخول عبر Google. يرجى المحاولة مرة أخرى.",
  config: "إعدادات Supabase غير مكتملة على الخادم.",
};

interface AuthPageProps {
  searchParams: Promise<{
    mode?: string;
    oauth?: string;
    error?: string;
    error_description?: string;
  }>;
}

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const params = await searchParams;
  const isSignin = params.mode === "signin";
  const isSignup = params.mode === "signup";
  const explicitMode = isSignin || isSignup;
  const initialMode = isSignin ? "signin" : "signup";
  const isOAuthCallback = params.oauth === "callback";
  const initialError = params.error_description
    ? translateAuthError(params.error_description)
    : params.error
      ? (ERROR_MESSAGES[params.error] ?? translateAuthError(params.error))
      : null;
  const isSupabaseConfigured = getSupabaseEnv() !== null;

  return (
    <main className="min-h-dvh bg-[#0E1117] text-[#FFFFFF]">
      <div className="mx-auto w-full max-w-md px-5 py-6 sm:px-6 sm:py-8">
        <header className="mb-6 flex items-center justify-between">
          <BrandLogo compact />
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] transition-colors hover:text-white"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>الرئيسية</span>
          </Link>
        </header>

        <AuthForm
          initialMode={initialMode}
          explicitMode={explicitMode}
          isOAuthCallback={isOAuthCallback}
          initialError={initialError}
          isSupabaseConfigured={isSupabaseConfigured}
        />
      </div>
    </main>
  );
}
