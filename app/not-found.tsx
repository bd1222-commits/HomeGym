import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[#0E1117] px-5 text-center text-[#FFFFFF]">
      <div className="mb-8">
        <BrandLogo compact />
      </div>
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#1A1F29] p-6">
        <p className="font-numeric text-4xl font-extrabold text-[#C8FF00]">404</p>
        <h1 className="font-heading mt-2 text-xl font-bold text-white">
          الصفحة غير موجودة
        </h1>
        <p className="mt-2 text-sm text-[#9CA3AF]">
          يبدو أن الرابط الذي تحاول فتحه غير متاح. يمكنك العودة إلى الصفحة
          الرئيسية.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-5 py-3 text-sm font-semibold text-[#0E1117]"
        >
          <ArrowRight className="h-4 w-4" />
          <span>العودة للرئيسية</span>
        </Link>
      </div>
    </main>
  );
}
