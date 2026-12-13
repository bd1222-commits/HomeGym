"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Dumbbell,
  Flame,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { trackAnalyticsEvent } from "@/lib/analytics";
import {
  formatDailyMinutes,
  formatWeeklyDays,
  LEVEL_LABELS,
  SAFETY_TAG_LABELS,
  saveOnboardingToStorage,
  TRACK_LABELS,
  type OnboardingAnswers,
} from "@/lib/onboarding";
import type { FitnessLevel, SafetyTag, Track } from "@/types/database";

const TOTAL_STEPS = 6;

const TRACK_OPTIONS: Array<{
  value: Track;
  title: string;
  description: string;
}> = [
  {
    value: "muscle",
    title: "بناء العضلات والشد بدون معدات",
    description: "تقوية عضلات الجسم وشد القوام باستخدام وزن الجسم فقط.",
  },
  {
    value: "fat_loss",
    title: "التخسيس وحرق الدهون",
    description: "حرق السعرات ورفع اللياقة عبر جلسات منزلية سريعة وفعّالة.",
  },
];

const LEVEL_OPTIONS: Array<{
  value: FitnessLevel;
  title: string;
  description: string;
}> = [
  {
    value: "beginner",
    title: "مبتدئ",
    description: "أبدأ من الأساسيات أو أعود بعد فترة انقطاع.",
  },
  {
    value: "intermediate",
    title: "متوسط",
    description: "أتمرن أحياناً وأستطيع إكمال تمارين متوسطة الشدة.",
  },
  {
    value: "advanced",
    title: "متقدم",
    description: "لياقتي عالية وأبحث عن تحدٍّ قوي ونتائج أسرع.",
  },
];

const DAILY_TIME_OPTIONS: Array<{
  value: number;
  title: string;
  description: string;
}> = [
  {
    value: 10,
    title: "10 دقائق",
    description: "جلسة سريعة تناسب الأيام المزدحمة.",
  },
  {
    value: 15,
    title: "15 دقيقة",
    description: "المدة الذهبية للاستمرارية وحرق الدهون أو الشد.",
  },
  {
    value: 25,
    title: "20–25 دقيقة",
    description: "تمرين متكامل بتركيز أعلى على التحمّل والقوة.",
  },
];

const SAFETY_OPTIONS: Array<{
  value: SafetyTag | "none";
  title: string;
  description: string;
}> = [
  {
    value: "no_jumping",
    title: "تمارين صامتة بدون قفز",
    description: "مناسبة للشقق وتُجنبك الصوت العالي أو إجهاد المفاصل.",
  },
  {
    value: "knee_friendly",
    title: "حماية الركبة",
    description: "نستبدل الحركات الضاغطة ببدائل آمنة للركبتين.",
  },
  {
    value: "back_friendly",
    title: "حماية أسفل الظهر",
    description: "تمارين مدروسة تدعم العمود الفقري دون انحناء مُجهد.",
  },
  {
    value: "wrist_friendly",
    title: "حماية المعصم",
    description: "استبدال الارتكاز على اليدين بوضعيات الساعد والوقوف.",
  },
  {
    value: "none",
    title: "لا توجد قيود",
    description: "مستعد لأداء جميع التمارين المنزلية بحرية.",
  },
];

const WEEKLY_DAYS_OPTIONS: Array<{
  value: number;
  title: string;
  description: string;
}> = [
  {
    value: 3,
    title: "3 أيام",
    description: "خطة مرنة لبناء العادة دون ضغط.",
  },
  {
    value: 4,
    title: "4 أيام",
    description: "توازن مثالي بين التمرين والاستشفاء.",
  },
  {
    value: 5,
    title: "5–6 أيام",
    description: "التزام قوي لتسريع التغيير والنتائج.",
  },
];

const LOADING_MESSAGES = [
  "تحليل هدفك ومستواك البدني...",
  "ضبط مدة التمرين اليومية...",
  "مراعاة أمان مفاصلك في الخطة...",
];

export function OnboardingQuiz() {
  const router = useRouter();

  const [step, setStep] = useState(1);
  const [phase, setPhase] = useState<"quiz" | "loading" | "result">("quiz");
  const [loadingMsgIndex, setLoadingMsgIndex] = useState(0);

  const [track, setTrack] = useState<Track | null>(null);
  const [level, setLevel] = useState<FitnessLevel | null>(null);
  const [dailyMinutes, setDailyMinutes] = useState<number | null>(null);
  const [safetyTags, setSafetyTags] = useState<SafetyTag[]>([]);
  const [noRestrictions, setNoRestrictions] = useState(false);
  const [weeklyDays, setWeeklyDays] = useState<number | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);

  useEffect(() => {
    trackAnalyticsEvent("onboarding_start");
  }, []);

  useEffect(() => {
    if (phase !== "loading") return;

    const msgTimer = setInterval(() => {
      setLoadingMsgIndex((prev) => (prev + 1) % LOADING_MESSAGES.length);
    }, 650);

    const doneTimer = setTimeout(() => {
      setPhase("result");
    }, 2000);

    return () => {
      clearInterval(msgTimer);
      clearTimeout(doneTimer);
    };
  }, [phase]);

  const progressPercentage =
    phase === "quiz" ? Math.round((step / TOTAL_STEPS) * 100) : 100;

  const toggleSafetyOption = (value: SafetyTag | "none") => {
    if (value === "none") {
      setSafetyTags([]);
      setNoRestrictions(true);
      return;
    }

    setNoRestrictions(false);
    setSafetyTags((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
  };

  const isCurrentStepValid = (): boolean => {
    switch (step) {
      case 1:
        return track !== null;
      case 2:
        return level !== null;
      case 3:
        return dailyMinutes !== null;
      case 4:
        return noRestrictions || safetyTags.length > 0;
      case 5:
        return weeklyDays !== null;
      case 6:
        return displayName.trim().length >= 2;
      default:
        return false;
    }
  };

  const handleNext = () => {
    if (step < TOTAL_STEPS) {
      if (!isCurrentStepValid()) return;
      setStep((prev) => prev + 1);
      return;
    }

    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setNameError("يرجى إدخال لقب لا يقل عن حرفين.");
      return;
    }

    setNameError(null);
    setLoadingMsgIndex(0);
    setPhase("loading");
    trackAnalyticsEvent("onboarding_complete", { track, level, dailyMinutes, weeklyDays });
  };

  const handleBack = () => {
    if (phase === "result") {
      setPhase("quiz");
      setStep(TOTAL_STEPS);
      return;
    }
    if (step > 1) {
      setStep((prev) => prev - 1);
    }
  };

  const handleContinueToPricing = () => {
    if (!track || !level || !dailyMinutes || !weeklyDays) return;

    const answers: OnboardingAnswers = {
      track,
      level,
      daily_minutes: dailyMinutes,
      safety_tags: noRestrictions ? [] : safetyTags,
      weekly_days: weeklyDays,
      display_name: displayName.trim().slice(0, 40),
      completed_at: new Date().toISOString(),
    };

    saveOnboardingToStorage(answers);
    router.push("/pricing");
  };

  if (phase === "loading") {
    return (
      <div className="flex min-h-[75dvh] flex-col items-center justify-center px-4 text-center">
        <div className="relative mb-8 flex h-28 w-28 items-center justify-center">
          <span className="animate-pulse-ring absolute inset-0 rounded-full border-2 border-[#C8FF00]/60" />
          <span className="h-24 w-24 animate-spin rounded-full border-4 border-[#1A1F29] border-t-[#C8FF00]" />
          <Sparkles className="absolute h-8 w-8 text-[#C8FF00]" />
        </div>
        <h1 className="font-heading text-2xl font-bold text-white">
          نجهّز خطتك الشخصية في HomeGym...
        </h1>
        <p className="mt-3 text-sm text-[#9CA3AF]">
          {LOADING_MESSAGES[loadingMsgIndex]}
        </p>
      </div>
    );
  }

  if (phase === "result" && track && level && dailyMinutes && weeklyDays) {
    return (
      <div className="space-y-6 pb-6">
        <div className="space-y-2 text-center">
          <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-[#C8FF00]/15 px-3.5 py-1 text-xs font-semibold text-[#C8FF00]">
            <Check className="h-3.5 w-3.5" />
            <span>تم إعداد خطتك بنجاح</span>
          </div>
          <h1 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
            أهلاً بك يا {displayName.trim()}!
          </h1>
          <p className="text-sm text-[#9CA3AF]">
            إليك ملخص برنامجك المنزلي المصمم خصيصاً لهدفك:
          </p>
        </div>

        {/* Personalized Summary Card */}
        <section className="rounded-3xl border border-[#C8FF00]/30 bg-[#1A1F29] p-5 shadow-[0_12px_40px_rgba(0,0,0,0.35)]">
          <div className="mb-4 flex items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0E1117] text-[#C8FF00]">
                <Dumbbell className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs text-[#9CA3AF]">المسار المختار</p>
                <p className="font-heading text-base font-bold text-white">
                  {TRACK_LABELS[track]}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-[#0E1117] p-3.5">
              <p className="text-xs text-[#9CA3AF]">المستوى</p>
              <p className="font-heading mt-1 text-base font-bold text-white">
                {LEVEL_LABELS[level]}
              </p>
            </div>
            <div className="rounded-2xl bg-[#0E1117] p-3.5">
              <p className="text-xs text-[#9CA3AF]">المدة اليومية</p>
              <p className="font-numeric mt-1 text-base font-bold text-[#C8FF00]">
                {formatDailyMinutes(dailyMinutes)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#0E1117] p-3.5">
              <p className="text-xs text-[#9CA3AF]">الالتزام الأسبوعي</p>
              <p className="font-numeric mt-1 text-base font-bold text-white">
                {formatWeeklyDays(weeklyDays)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#0E1117] p-3.5">
              <p className="text-xs text-[#9CA3AF]">حماية التمارين</p>
              <p className="mt-1 text-sm font-semibold text-white">
                {safetyTags.length === 0
                  ? "بدون قيود"
                  : `${safetyTags.length} تخصيصات`}
              </p>
            </div>
          </div>

          {safetyTags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {safetyTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0E1117] px-3 py-1.5 text-xs font-medium text-[#FFFFFF]"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#C8FF00]" />
                  {SAFETY_TAG_LABELS[tag]}
                </span>
              ))}
            </div>
          )}

          <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#0E1117]/80 px-3.5 py-2.5 text-xs text-[#9CA3AF]">
            <Flame className="h-4 w-4 shrink-0 text-[#FF6B00]" />
            <span>
              اليوم الأول مجاني بالكامل لتبدأ سلسلة التزامك اليومية فوراً.
            </span>
          </div>
        </section>

        <div className="space-y-3">
          <button
            type="button"
            onClick={handleContinueToPricing}
            className="flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3.5 text-base font-semibold text-[#0E1117] shadow-[0_8px_30px_rgba(200,255,0,0.22)] transition-transform active:scale-[0.98]"
          >
            <span>عرض خطتي وبدء التحدي</span>
            <ArrowLeft className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={handleBack}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-center text-sm font-medium text-[#9CA3AF] transition-colors hover:text-white"
          >
            تعديل الإجابات
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[82dvh] flex-col justify-between pb-4">
      <div>
        {/* Header & Top Progress Bar */}
        <div className="mb-7 space-y-4">
          <div className="flex items-center justify-between">
            {step > 1 ? (
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-white/25"
              >
                <ArrowRight className="h-4 w-4" />
                <span>السابق</span>
              </button>
            ) : (
              <Link
                href="/"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#1A1F29] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] transition-colors hover:text-white"
              >
                <ArrowRight className="h-4 w-4" />
                <span>الرئيسية</span>
              </Link>
            )}

            <span className="font-numeric rounded-xl bg-[#1A1F29] px-3 py-1.5 text-xs font-bold text-[#C8FF00]">
              {step} / {TOTAL_STEPS}
            </span>
          </div>

          <div
            className="h-2 w-full overflow-hidden rounded-full bg-[#1A1F29]"
            role="progressbar"
            aria-valuenow={progressPercentage}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-[#C8FF00] transition-all duration-300 ease-out"
              style={{ width: `${progressPercentage}%` }}
            />
          </div>
        </div>

        {/* Questions */}
        {step === 1 && (
          <div className="space-y-4">
            <h1 className="font-heading text-2xl font-bold text-white">
              ما هدفك الأساسي الآن؟
            </h1>
            <div className="space-y-3">
              {TRACK_OPTIONS.map((option) => {
                const selected = track === option.value;
                return (
                  <OptionCard
                    key={option.value}
                    selected={selected}
                    title={option.title}
                    description={option.description}
                    onClick={() => setTrack(option.value)}
                  />
                );
              })}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h1 className="font-heading text-2xl font-bold text-white">
              ما مستواك الرياضي حالياً؟
            </h1>
            <div className="space-y-3">
              {LEVEL_OPTIONS.map((option) => {
                const selected = level === option.value;
                return (
                  <OptionCard
                    key={option.value}
                    selected={selected}
                    title={option.title}
                    description={option.description}
                    onClick={() => setLevel(option.value)}
                  />
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h1 className="font-heading text-2xl font-bold text-white">
              كم دقيقة تناسبك يومياً؟
            </h1>
            <div className="space-y-3">
              {DAILY_TIME_OPTIONS.map((option) => {
                const selected = dailyMinutes === option.value;
                return (
                  <OptionCard
                    key={option.value}
                    selected={selected}
                    title={option.title}
                    description={option.description}
                    onClick={() => setDailyMinutes(option.value)}
                    numericTitle
                  />
                );
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <h1 className="font-heading text-2xl font-bold text-white">
                هل نراعي أي ملاحظات في تمارينك؟
              </h1>
              <p className="text-sm text-[#9CA3AF]">
                يمكنك اختيار أكثر من خيار، وسنُخصّص تمارينك وفقاً لها.
              </p>
            </div>
            <div className="space-y-3">
              {SAFETY_OPTIONS.map((option) => {
                const selected =
                  option.value === "none"
                    ? noRestrictions
                    : safetyTags.includes(option.value);
                return (
                  <OptionCard
                    key={option.value}
                    selected={selected}
                    title={option.title}
                    description={option.description}
                    onClick={() => toggleSafetyOption(option.value)}
                  />
                );
              })}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <h1 className="font-heading text-2xl font-bold text-white">
              كم يوماً في الأسبوع تلتزم بالتمرين؟
            </h1>
            <div className="space-y-3">
              {WEEKLY_DAYS_OPTIONS.map((option) => {
                const selected = weeklyDays === option.value;
                return (
                  <OptionCard
                    key={option.value}
                    selected={selected}
                    title={option.title}
                    description={option.description}
                    onClick={() => setWeeklyDays(option.value)}
                    numericTitle
                  />
                );
              })}
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-5">
            <div className="space-y-2">
              <h1 className="font-heading text-2xl leading-snug font-bold text-white">
                ما اللقب الذي تحب أن تظهر به في التصنيف والدردشة؟
              </h1>
              <p className="text-sm text-[#9CA3AF]">
                سيظهر هذا الاسم لزملائك في لوحة المتصدرين وغرف التشجيع.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="display-name-input"
                className="block text-sm font-medium text-[#FFFFFF]"
              >
                اللقب أو الاسم الرياضي
              </label>
              <input
                id="display-name-input"
                type="text"
                value={displayName}
                maxLength={30}
                autoFocus
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && isCurrentStepValid()) {
                    handleNext();
                  }
                }}
                placeholder="مثال: أبو عمر، سارة فيت، البطل"
                className="min-h-[56px] w-full rounded-2xl border border-white/15 bg-[#1A1F29] px-4 text-base text-white placeholder-[#9CA3AF]/60 transition-colors focus:border-[#C8FF00] focus:outline-none"
              />
              {nameError && (
                <p className="text-xs font-medium text-red-400">{nameError}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sticky Continue Button */}
      <div className="pt-6">
        <button
          type="button"
          onClick={handleNext}
          disabled={!isCurrentStepValid()}
          className="flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#C8FF00] px-6 py-3.5 text-base font-semibold text-[#0E1117] transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[#1A1F29] disabled:text-[#9CA3AF]"
        >
          <span>{step === TOTAL_STEPS ? "عرض نتيجتي" : "التالي"}</span>
          <ArrowLeft className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

interface OptionCardProps {
  selected: boolean;
  title: string;
  description: string;
  onClick: () => void;
  numericTitle?: boolean;
}

function OptionCard({
  selected,
  title,
  description,
  onClick,
  numericTitle = false,
}: OptionCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`flex min-h-[76px] w-full cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 text-right transition-all active:scale-[0.99] ${
        selected
          ? "border-[#C8FF00] bg-[#C8FF00]/10 shadow-[0_0_0_1px_rgba(200,255,0,0.35)]"
          : "border-white/10 bg-[#1A1F29] hover:border-white/25"
      }`}
    >
      <div className="space-y-1">
        <p
          className={`${
            numericTitle ? "font-numeric" : "font-heading"
          } text-base font-bold ${selected ? "text-[#C8FF00]" : "text-white"}`}
        >
          {title}
        </p>
        <p className="text-xs leading-relaxed text-[#9CA3AF]">{description}</p>
      </div>

      <span
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
          selected
            ? "border-[#C8FF00] bg-[#C8FF00] text-[#0E1117]"
            : "border-white/20 bg-[#0E1117]"
        }`}
      >
        {selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
      </span>
    </button>
  );
}
