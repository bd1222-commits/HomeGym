import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { getPublishedCmsSettings } from "@/lib/cms";

export const metadata: Metadata = {
  title: "سياسة الخصوصية | HomeGym",
  description: "سياسة الخصوصية وحماية بيانات المستخدمين في HomeGym.",
};

export default async function PrivacyPage() {
  const cms = await getPublishedCmsSettings();

  return (
    <main className="min-h-dvh bg-[#0E1117] text-[#FFFFFF]">
      <div className="mx-auto w-full max-w-2xl space-y-6 px-5 py-6 sm:px-6 sm:py-8">
        <header className="flex items-center justify-between">
          <BrandLogo compact />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-2 text-xs text-white"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            الرئيسية
          </Link>
        </header>

        <article className="space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-6">
          <h1 className="font-heading text-2xl font-extrabold text-white">
            سياسة الخصوصية
          </h1>
          <div className="whitespace-pre-line text-sm leading-relaxed text-[#9CA3AF]">
            {cms.privacyContent}
          </div>
        </article>
      </div>
    </main>
  );
}
