import type { Metadata } from "next";
import { BrandLogo } from "@/components/BrandLogo";
import { OnboardingQuiz } from "@/components/OnboardingQuiz";

export const metadata: Metadata = {
  title: "صمّم خطتك الشخصية",
  description:
    "اختبار تفاعلي موحد لتخصيص هدفك (التخسيس أو الجسم بالكامل) ومستواك والبدائل المناسبة لك.",
};

export default function OnboardingPage() {
  return (
    <main className="min-h-dvh bg-[#0E1117] text-[#FFFFFF]">
      <div className="mx-auto w-full max-w-lg px-5 py-5 sm:px-6 sm:py-7">
        <header className="mb-5 flex items-center justify-between">
          <BrandLogo compact />
          <span className="text-xs font-medium text-[#9CA3AF]">
            تخصيص الخطة
          </span>
        </header>

        <OnboardingQuiz />
      </div>
    </main>
  );
}
