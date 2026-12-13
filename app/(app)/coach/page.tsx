import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Bot, RefreshCw, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { CoachWaitlistCard } from "@/components/CoachWaitlistCard";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "المدرب الذكي | قريباً",
  description: "تعرّف على المدرب الشخصي بالذكاء الاصطناعي في HomeGym v2.",
};

const COACH_FEATURES = [
  {
    icon: RefreshCw,
    title: "تبديل جلسة اليوم عند التعب",
    description:
      "أخبر مدربك إذا كان يومك مزدحماً أو شعرت بإرهاق، وسيعدّل شدة ومدّة جلسة اليوم فوراً.",
  },
  {
    icon: ShieldCheck,
    title: "بدائل آمنة للركبة والظهر",
    description:
      "يقترح حركات بديلة لحظياً لحماية مفاصلك دون أن تفقد فعالية التمرين.",
  },
  {
    icon: TrendingUp,
    title: "متابعة الانقطاع تلقائياً",
    description:
      "إذا توقفت لعدة أيام، يبني لك خطة عودة تدريجية تعيدك لسلسلتك دون إجهاد.",
  },
];

export default async function CoachPage() {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/auth");
  }

  const [{ data: existingEntry }, rpcCountResult, fallbackCountResult] =
    await Promise.all([
      supabase
        .from("coach_waitlist")
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.rpc("get_coach_waitlist_count"),
      supabase
        .from("coach_waitlist")
        .select("id", { count: "exact", head: true }),
    ]);

  const initialJoined = Boolean(existingEntry);
  const rpcCount =
    typeof rpcCountResult.data === "number" ? rpcCountResult.data : null;
  const initialCount =
    rpcCount ?? fallbackCountResult.count ?? (initialJoined ? 1 : 0);

  return (
    <main className="mx-auto w-full max-w-lg space-y-6 px-5 py-5 sm:px-6 sm:py-7">
      <header className="flex items-center justify-between">
        <BrandLogo href="/dashboard" compact />
        <span className="inline-flex items-center gap-1 rounded-full bg-[#C8FF00] px-3 py-1 text-xs font-bold text-[#0E1117]">
          <Sparkles className="h-3.5 w-3.5" />
          <span>قريباً في v2</span>
        </span>
      </header>

      {/* Hero Showcase */}
      <section className="rounded-3xl border border-[#C8FF00]/30 bg-[#1A1F29] p-6 text-center shadow-[0_12px_36px_rgba(0,0,0,0.35)]">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#C8FF00]/30 bg-[#0E1117] text-[#C8FF00]">
          <Bot className="h-8 w-8" />
        </div>
        <h1 className="font-heading text-2xl font-extrabold text-white">
          المدرب الشخصي الذكي
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">
          مساعدك الرياضي الذكي داخل HomeGym، يتكيّف مع طاقتك اليومية ومفاصلك
          لضمان استمرارك بأمان.
        </p>

        <div className="mt-6">
          <CoachWaitlistCard
            userId={user.id}
            initialJoined={initialJoined}
            initialCount={initialCount}
          />
        </div>
      </section>

      {/* Features */}
      <section className="space-y-3">
        <h2 className="font-heading text-base font-bold text-white">
          ما الذي سيقدمه لك المدرب؟
        </h2>
        <div className="space-y-2.5">
          {COACH_FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <article
                key={feature.title}
                className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-[#1A1F29] p-4"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0E1117] text-[#C8FF00]">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="space-y-1">
                  <h3 className="font-heading text-sm font-bold text-white">
                    {feature.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-[#9CA3AF]">
                    {feature.description}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}
