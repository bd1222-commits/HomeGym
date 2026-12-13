import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { PricingView } from "@/components/PricingView";
import { getPublishedCmsSettings } from "@/lib/cms";

export const metadata: Metadata = {
  title: "خطط الاشتراك | HomeGym PRO",
  description: "اختر باقة HomeGym PRO أو أكمل بالخطة المجانية وابدأ تمرينك الأول.",
};

export default async function PricingPage() {
  const cms = await getPublishedCmsSettings();

  return (
    <main className="min-h-dvh bg-[#0E1117] text-[#FFFFFF]">
      <div className="mx-auto w-full max-w-lg px-5 py-5 sm:px-6 sm:py-7">
        <header className="mb-6 flex items-center justify-between">
          <BrandLogo compact />
          <Link
            href="/onboarding"
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] transition-colors hover:text-white"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>الاختبار</span>
          </Link>
        </header>

        <PricingView
          pricingDisplay={cms.pricingDisplay}
          promoOffers={cms.promoOffers}
        />
      </div>
    </main>
  );
}
