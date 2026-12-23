import Link from "next/link";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  Dumbbell,
  Flame,
  Info,
  Play,
  ShieldCheck,
  Sparkles,
  Timer,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import type { CmsContent, LandingSectionId } from "@/lib/cms-types";

interface LandingPageViewProps {
  cms: CmsContent;
  isPreview?: boolean;
}

export function LandingPageView({ cms, isPreview = false }: LandingPageViewProps) {
  const lc = cms.landingConfig;
  const activeCases = [...lc.beforeAfter.cases]
    .filter((c) => c.active && c.image_url?.trim())
    .sort((a, b) => a.order_index - b.order_index);

  const sectionRenderers: Record<LandingSectionId, () => React.ReactNode> = {
    hero: () => (
      <section
        key="hero"
        className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-[#1A1F29] to-[#12161E] px-5 py-8 sm:px-10 sm:py-12"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-[#C8FF00]/12 blur-[100px]"
        />

        <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#C8FF00]/30 bg-[#0E1117]/80 px-3.5 py-1.5 text-xs font-semibold text-[#C8FF00]">
              <Timer className="h-3.5 w-3.5" />
              <span>{lc.hero.badge}</span>
            </div>

            <h1 className="font-heading text-3xl leading-[1.32] font-extrabold tracking-tight text-white sm:text-4xl lg:text-[42px]">
              {cms.heroTitle || lc.hero.title}
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-[#9CA3AF] sm:text-base">
              {cms.heroSubtitle || lc.hero.subtitle}
            </p>

            {/* Primary CTA (ALWAYS preserved -> /onboarding) + Secondary Sign-In */}
            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
              <Link
                href="/onboarding"
                className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-7 py-3.5 text-base font-extrabold text-[#0E1117] shadow-[0_10px_32px_rgba(200,255,0,0.24)] transition-transform hover:scale-[1.01] active:scale-[0.98]"
              >
                <span>{lc.hero.primaryCtaText || "ابدأ الاختبار الآن"}</span>
                <ArrowLeft className="h-5 w-5" />
              </Link>

              <Link
                href="/auth?mode=signin"
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-white/15 bg-[#0E1117] px-5 py-3 text-sm font-semibold text-white transition-colors hover:border-[#C8FF00]/50 hover:text-[#C8FF00]"
              >
                <span>{lc.hero.secondaryCtaText || "تسجيل الدخول"}</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-[#9CA3AF]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#C8FF00]" />
                بدون معدات أو أوزان
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#C8FF00]" />
                15 أو 30 أو 45 دقيقة يومياً
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#C8FF00]" />
                مراعاة قيود الركبة والظهر والمعصم
              </span>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center lg:col-span-4">
            <div className="w-full max-w-[240px] overflow-hidden rounded-3xl border border-[#C8FF00]/30 bg-[#11161d] p-2 shadow-[0_16px_45px_rgba(0,0,0,0.45)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  !lc.hero.logoImagePath ||
                  lc.hero.logoImagePath.includes("homegym-logo.jpg")
                    ? "/logo.png?v=4"
                    : lc.hero.logoImagePath
                }
                alt="شعار HomeGym"
                className="aspect-square w-full rounded-2xl object-contain"
              />
            </div>
          </div>
        </div>
      </section>
    ),

    before_after: () =>
      activeCases.length === 0 ? null : (
        <section key="before_after" className="space-y-5">
          <div className="space-y-2 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C8FF00]/30 bg-[#1A1F29] px-3 py-1 text-[11px] font-bold text-[#C8FF00]">
              <Sparkles className="h-3.5 w-3.5" />
              رحلة التحول
            </span>
            <h2 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
              {lc.beforeAfter.title}
            </h2>
            <p className="mx-auto max-w-2xl text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
              {lc.beforeAfter.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {activeCases.map((item) => (
              <article
                key={item.id}
                className="group flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#1A1F29] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#C8FF00]/45"
              >
                <div className="relative w-full bg-white">
                  {/* Full aspect ratio preserved so no body parts are clipped */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.image_url}
                    alt={item.title}
                    loading="lazy"
                    decoding="async"
                    className="aspect-video w-full object-contain"
                  />
                  <span className="absolute top-2.5 right-2.5 rounded-lg bg-[#0E1117]/85 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-xs">
                    قبل
                  </span>
                  <span className="absolute top-2.5 left-2.5 rounded-lg bg-[#C8FF00] px-2.5 py-1 text-[10px] font-extrabold text-[#0E1117]">
                    بعد
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between space-y-2 p-4">
                  <div className="space-y-1.5">
                    <span className="inline-flex rounded-lg bg-[#0E1117] px-2.5 py-1 text-[10px] font-bold text-[#C8FF00]">
                      {item.category === "muscle"
                        ? "هدف: بناء العضلات"
                        : "هدف: خسارة الوزن"}
                    </span>
                    <h3 className="font-heading text-base font-bold text-white">
                      {item.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#9CA3AF]">
                      {item.description}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {lc.beforeAfter.disclaimer && (
            <div className="flex items-start gap-2 rounded-2xl border border-white/10 bg-[#1A1F29]/70 px-4 py-3 text-[11px] leading-relaxed text-[#9CA3AF]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#C8FF00]" />
              <p>{lc.beforeAfter.disclaimer}</p>
            </div>
          )}
        </section>
      ),

    how_it_works: () => (
      <section key="how_it_works" className="space-y-5">
        <div className="space-y-2 text-center">
          <h2 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
            {lc.howItWorks.title}
          </h2>
          <p className="mx-auto max-w-2xl text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
            {lc.howItWorks.subtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {lc.howItWorks.steps.map((step, idx) => (
            <article
              key={idx}
              className="rounded-3xl border border-white/10 bg-[#1A1F29] p-5 transition-colors hover:border-[#C8FF00]/40"
            >
              <span className="font-numeric mb-3 inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#C8FF00] text-base font-extrabold text-[#0E1117]">
                {idx + 1}
              </span>
              <h3 className="font-heading text-base font-bold text-white">
                {step.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#9CA3AF]">
                {step.description}
              </p>
            </article>
          ))}
        </div>
      </section>
    ),

    goals: () => (
      <section key="goals" className="space-y-5">
        <div className="space-y-2 text-center">
          <h2 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
            {lc.goals.title}
          </h2>
          <p className="mx-auto max-w-2xl text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
            {lc.goals.subtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <article className="flex flex-col justify-between space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-6 transition-colors hover:border-[#C8FF00]/45">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0E1117] text-[#C8FF00]">
                  <Dumbbell className="h-5 w-5" />
                </span>
                <span className="rounded-xl bg-[#0E1117] px-3 py-1 text-[11px] font-semibold text-[#C8FF00]">
                  {lc.goals.muscleBadge}
                </span>
              </div>
              <h3 className="font-heading text-xl font-extrabold text-white">
                {lc.goals.muscleTitle}
              </h3>
              <p className="text-xs leading-relaxed text-[#9CA3AF]">
                {lc.goals.muscleDesc}
              </p>
              <ul className="space-y-2 pt-1 text-xs text-white">
                {lc.goals.muscleBullets.map((b, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#C8FF00]" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Link
              href="/onboarding"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-[#C8FF00]/40 bg-[#0E1117] px-4 text-xs font-bold text-[#C8FF00] transition hover:bg-[#C8FF00] hover:text-[#0E1117]"
            >
              <span>ابدأ مسار بناء العضلات</span>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </article>

          <article className="flex flex-col justify-between space-y-4 rounded-3xl border border-white/10 bg-[#1A1F29] p-6 transition-colors hover:border-[#C8FF00]/45">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0E1117] text-[#FF6B00]">
                  <Flame className="h-5 w-5" />
                </span>
                <span className="rounded-xl bg-[#0E1117] px-3 py-1 text-[11px] font-semibold text-[#FF6B00]">
                  {lc.goals.fatLossBadge}
                </span>
              </div>
              <h3 className="font-heading text-xl font-extrabold text-white">
                {lc.goals.fatLossTitle}
              </h3>
              <p className="text-xs leading-relaxed text-[#9CA3AF]">
                {lc.goals.fatLossDesc}
              </p>
              <ul className="space-y-2 pt-1 text-xs text-white">
                {lc.goals.fatLossBullets.map((b, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#C8FF00]" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Link
              href="/onboarding"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-[#C8FF00]/40 bg-[#0E1117] px-4 text-xs font-bold text-[#C8FF00] transition hover:bg-[#C8FF00] hover:text-[#0E1117]"
            >
              <span>ابدأ مسار خسارة الوزن</span>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </article>
        </div>
      </section>
    ),

    features: () => (
      <section key="features" className="space-y-5">
        <div className="space-y-2 text-center">
          <h2 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
            {lc.features.title}
          </h2>
          <p className="mx-auto max-w-2xl text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
            {lc.features.subtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {lc.features.items.map((feat, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-white/10 bg-[#1A1F29] p-4 transition-colors hover:border-[#C8FF00]/35"
            >
              <div className="mb-2 flex items-center gap-2">
                <Award className="h-4 w-4 shrink-0 text-[#C8FF00]" />
                <h3 className="font-heading text-sm font-bold text-white">
                  {feat.title}
                </h3>
              </div>
              <p className="text-xs leading-relaxed text-[#9CA3AF]">
                {feat.description}
              </p>
            </div>
          ))}
        </div>
      </section>
    ),

    workout_preview: () => (
      <section
        key="workout_preview"
        className="grid grid-cols-1 items-center gap-6 rounded-3xl border border-white/10 bg-[#1A1F29] p-6 lg:grid-cols-12"
      >
        <div className="space-y-4 lg:col-span-6">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0E1117] px-3 py-1 text-[11px] font-bold text-[#C8FF00]">
            <Play className="h-3.5 w-3.5 fill-current" />
            تجربة تدريب حقيقية
          </span>
          <h2 className="font-heading text-2xl font-extrabold text-white">
            {lc.workoutPreview.title}
          </h2>
          <p className="text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
            {lc.workoutPreview.subtitle}
          </p>

          <ul className="space-y-2.5 text-xs text-white">
            {[
              lc.workoutPreview.videoLabel,
              lc.workoutPreview.restLabel,
              lc.workoutPreview.nextExerciseLabel,
              lc.workoutPreview.progressLabel,
            ].map((line, idx) => (
              <li key={idx} className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#C8FF00]/15 text-[#C8FF00]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Realistic Mobile Player Preview Frame */}
        <div className="lg:col-span-6">
          <div className="mx-auto max-w-sm space-y-3 rounded-3xl border border-[#C8FF00]/30 bg-[#0E1117] p-4 shadow-2xl">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-[#C8FF00]">
                {lc.workoutPreview.screenTitle}
              </span>
              <span className="font-numeric rounded-lg bg-[#1A1F29] px-2 py-0.5 text-white">
                65%
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1A1F29]">
              <div className="h-full w-[65%] rounded-full bg-[#C8FF00]" />
            </div>

            <div className="flex aspect-[16/9] flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#1A1F29] p-4 text-center">
              <Dumbbell className="h-8 w-8 text-[#C8FF00]" />
              <p className="font-heading text-sm font-bold text-white">
                الضغط المائل على سطح مرتفع (Incline Push-Up)
              </p>
              <span className="font-numeric rounded-lg bg-[#C8FF00] px-2.5 py-0.5 text-[11px] font-extrabold text-[#0E1117]">
                المجموعة 2 من 3 • 12 تكرار
              </span>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#1A1F29] px-3 py-2.5 text-[11px]">
              <span className="text-[#9CA3AF]">وقت الراحة: 00:45</span>
              <span className="font-numeric rounded-lg border border-[#C8FF00]/40 px-2 py-0.5 font-bold text-[#C8FF00]">
                +15 ثانية
              </span>
            </div>

            <div className="rounded-2xl border border-[#C8FF00]/20 bg-[#1A1F29]/80 px-3 py-2 text-[11px] text-[#9CA3AF]">
              <span className="font-bold text-[#C8FF00]">استعد للتمرين التالي: </span>
              تمرين الظهر W-Y-T على البطن
            </div>
          </div>
        </div>
      </section>
    ),

    faq: () =>
      cms.faqItems.length === 0 ? null : (
        <section key="faq" className="space-y-4">
          <div className="space-y-1.5 text-center">
            <h2 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
              {lc.faq.title}
            </h2>
            <p className="text-xs text-[#9CA3AF] sm:text-sm">
              {lc.faq.subtitle}
            </p>
          </div>

          <div className="mx-auto max-w-3xl space-y-2.5">
            {cms.faqItems.map((faq, idx) => (
              <details
                key={idx}
                className="rounded-2xl border border-white/10 bg-[#1A1F29] px-4 py-3.5 text-xs sm:text-sm"
              >
                <summary className="cursor-pointer font-bold text-white">
                  {faq.q}
                </summary>
                <p className="mt-2.5 leading-relaxed text-[#9CA3AF]">{faq.a}</p>
              </details>
            ))}
          </div>
        </section>
      ),

    final_cta: () => (
      <section
        key="final_cta"
        className="rounded-3xl border border-[#C8FF00]/35 bg-gradient-to-br from-[#1A1F29] to-[#12161E] px-5 py-8 text-center sm:px-10 sm:py-10"
      >
        <div className="mx-auto max-w-xl space-y-4">
          <h2 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
            {lc.finalCta.title}
          </h2>
          <p className="text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
            {lc.finalCta.subtitle}
          </p>
          <div className="pt-1">
            <Link
              href="/onboarding"
              className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-8 py-3.5 text-base font-extrabold text-[#0E1117] shadow-[0_10px_32px_rgba(200,255,0,0.24)] transition-transform hover:scale-[1.01] active:scale-[0.98] sm:w-auto"
            >
              <span>{lc.finalCta.buttonText || "ابدأ الاختبار الآن"}</span>
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </div>
        </div>
      </section>
    ),
  };

  return (
    <div className="min-h-dvh bg-[#0E1117] text-[#FFFFFF]">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 py-5 sm:px-6 sm:py-8">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-3">
          <BrandLogo href={isPreview ? undefined : "/"} />
          <div className="flex items-center gap-2">
            <Link
              href="/auth?mode=signin"
              className="inline-flex min-h-[40px] items-center rounded-xl border border-white/15 bg-[#1A1F29] px-4 text-xs font-semibold text-white transition-colors hover:border-[#C8FF00]/50 hover:text-[#C8FF00]"
            >
              {lc.hero.secondaryCtaText || "تسجيل الدخول"}
            </Link>
            <Link
              href="/onboarding"
              className="hidden min-h-[40px] items-center gap-1 rounded-xl bg-[#C8FF00] px-4 text-xs font-extrabold text-[#0E1117] sm:inline-flex"
            >
              <span>{lc.hero.primaryCtaText || "ابدأ الاختبار الآن"}</span>
            </Link>
          </div>
        </header>

        {cms.announcementBanner.enabled && cms.announcementBanner.text && (
          <div className="rounded-2xl border border-[#C8FF00]/35 bg-[#C8FF00]/10 px-4 py-2.5 text-center text-xs font-semibold text-[#C8FF00]">
            {cms.announcementBanner.text}
          </div>
        )}

        {/* Dynamic Ordered & Visibility-Controlled Sections */}
        <div className="space-y-12">
          {lc.sections
            .filter((sec) => sec.visible)
            .map((sec) => sectionRenderers[sec.id]?.())}
        </div>

        {/* Footer */}
        <footer className="space-y-3 border-t border-white/10 pt-6 text-center text-xs text-[#9CA3AF]">
          <div className="flex items-center justify-center gap-4 text-[11px]">
            <Link href="/terms" className="hover:text-white">
              شروط الاستخدام
            </Link>
            <span>•</span>
            <Link href="/privacy" className="hover:text-white">
              سياسة الخصوصية
            </Link>
          </div>
          <p className="text-[11px] text-[#9CA3AF]">
            HomeGym — منصة اللياقة المنزلية العربية بدون معدات
          </p>
        </footer>
      </div>
    </div>
  );
}
