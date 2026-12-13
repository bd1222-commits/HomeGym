import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { ResetPasswordForm } from "@/components/ResetPasswordForm";

export const metadata: Metadata = {
  title: "إعادة تعيين كلمة المرور",
  description: "اختر كلمة مرور جديدة لحسابك في HomeGym.",
};

export default function ResetPasswordPage() {
  return (
    <main className="min-h-dvh bg-[#0E1117] text-[#FFFFFF]">
      <div className="mx-auto w-full max-w-md px-5 py-6 sm:px-6 sm:py-8">
        <header className="mb-6 flex items-center justify-between">
          <BrandLogo compact />
          <Link
            href="/auth?mode=signin"
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] transition-colors hover:text-white"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>تسجيل الدخول</span>
          </Link>
        </header>

        <ResetPasswordForm />
      </div>
    </main>
  );
}
